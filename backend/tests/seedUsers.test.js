// Tests for scripts/seed-users.js with supabase-js replaced by an in-memory fake.

const accounts = new Map(); // email -> { id, password, fullName }
const profiles = new Map(); // id -> { phone }
const bookings = [];
let nextId = 1;

function mockClient(url, key, options = {}) {
  const token = options.global?.headers?.Authorization?.replace('Bearer ', '');
  const isAdmin = key === 'sb_secret_test';
  return {
    auth: {
      admin: {
        async createUser({ email, password, user_metadata }) {
          if (!isAdmin) return { error: { message: 'not allowed' } };
          if (accounts.has(email)) return { error: { code: 'email_exists', message: 'already registered' } };
          accounts.set(email, { id: `user-${nextId++}`, password, fullName: user_metadata.full_name });
          return { data: { user: { email } }, error: null };
        },
      },
      async signInWithPassword({ email, password }) {
        const account = accounts.get(email);
        if (!account || account.password !== password) return { data: {}, error: { message: 'Invalid login' } };
        return { data: { user: { id: account.id }, session: { access_token: account.id } }, error: null };
      },
    },
    from(table) {
      return {
        update(values) {
          return {
            async eq(column, value) {
              if (table !== 'profiles' || column !== 'id' || value !== token) return { error: { message: 'denied' } };
              profiles.set(value, values);
              return { error: null };
            },
          };
        },
      };
    },
    async rpc(fn, args) {
      if (fn === 'list_cities') return { data: [{ city: 'Agra', spaces: 2 }, { city: 'Pune', spaces: 1 }], error: null };
      if (fn === 'search_spaces') return { data: [{ id: 1 }, { id: 2 }], error: null };
      if (fn === 'book_spot') {
        if (!token) return { error: { code: 'PK401', message: 'sign in' } };
        if (args.p_space_id === 2 && bookings.some((b) => b.p_space_id === 2)) {
          return { error: { code: 'PK409', message: 'full' } };
        }
        bookings.push({ ...args, user: token });
        return { data: {}, error: null };
      }
      return { error: { message: `unknown ${fn}` } };
    },
  };
}

jest.mock('@supabase/supabase-js', () => ({ createClient: (...args) => mockClient(...args) }));

const { readConfig, sampleSlot, sampleUser, seed, rng } = require('../scripts/seed-users');

const env = {
  SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
  SEED_USER_PASSWORD: 'demo-password',
  SEED_USERS: '5',
  SEED_BOOKINGS_PER_USER: '2',
};

beforeEach(() => {
  accounts.clear();
  profiles.clear();
  bookings.length = 0;
});

describe('config', () => {
  test('needs the secret key and a password', () => {
    expect(() => readConfig({ ...env, SUPABASE_SECRET_KEY: '' })).toThrow(/SUPABASE_SECRET_KEY/);
    expect(() => readConfig({ ...env, SUPABASE_SECRET_KEY: 'sb_publishable_x' })).toThrow(/secret/);
    expect(() => readConfig({ ...env, SEED_USER_PASSWORD: 'short' })).toThrow(/8 characters/);
  });

  test('caps the amount of data', () => {
    expect(readConfig({ ...env, SEED_USERS: '99999', SEED_BOOKINGS_PER_USER: '500' })).toMatchObject({
      users: 1000,
      bookingsPerUser: 20,
    });
  });
});

test('sample users have unique emails and valid phone numbers', () => {
  const users = Array.from({ length: 400 }, (_, i) => sampleUser(i));
  expect(new Set(users.map((u) => u.email)).size).toBe(400);
  expect(users.every((u) => /^[0-9+() -]{7,20}$/.test(u.phone))).toBe(true);
});

test('sample slots are in the future, on the hour and at most 6 hours long', () => {
  const random = rng(1);
  const now = new Date();
  for (let i = 0; i < 200; i += 1) {
    const { startsAt, endsAt } = sampleSlot(random, now);
    const hours = (new Date(endsAt) - new Date(startsAt)) / 3_600_000;
    expect(new Date(startsAt) > now).toBe(true);
    expect(new Date(startsAt).getMinutes()).toBe(0);
    expect(hours).toBeGreaterThanOrEqual(1);
    expect(hours).toBeLessThanOrEqual(6);
  }
});

test('creates users, sets profiles and books as each user', async () => {
  const totals = await seed(readConfig(env), () => {});
  expect(totals.created).toBe(5);
  expect(accounts.size).toBe(5);
  expect(profiles.size).toBe(5);
  expect(totals.bookings + totals.full).toBe(10);
  expect(new Set(bookings.map((b) => b.user)).size).toBeGreaterThan(1);
});

test('running again skips existing users and adds no bookings', async () => {
  await seed(readConfig(env), () => {});
  const before = bookings.length;
  const totals = await seed(readConfig(env), () => {});
  expect(totals).toMatchObject({ created: 0, existing: 5, bookings: 0 });
  expect(bookings.length).toBe(before);
});
