// Database tests: run the real migration on a throwaway Postgres database and
// check row level security, booking rules and behaviour under concurrent load.
// Needs DATABASE_URL pointing at a Postgres server you can create databases on
// (CI starts one). Skipped when DATABASE_URL is not set.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client, Pool } = require('pg');

const ADMIN_URL = process.env.DATABASE_URL;
const describeDb = ADMIN_URL ? describe : describe.skip;
const SQL_DIR = path.join(__dirname, '..', '..', '..', 'supabase');

const read = (...parts) => fs.readFileSync(path.join(SQL_DIR, ...parts), 'utf8');
const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

describeDb('database', () => {
  const dbName = `aksn_test_${crypto.randomBytes(4).toString('hex')}`;
  let admin; // superuser connection to the test database
  let pool;
  let userA;
  let userB;
  let spaceId; // capacity 3 four-wheelers, rate 50
  let loadLotId; // capacity 1

  async function asRole(role, userId, fn) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId || '']);
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
  }
  const asUser = (userId, fn) => asRole('authenticated', userId, fn);
  const asAnon = (fn) => asRole('anon', null, fn);

  const book = (userId, space, startH, endH, type = '4w') =>
    asUser(userId, (c) =>
      c.query('select * from public.book_spot($1, $2, $3, $4)', [space, type, hoursFromNow(startH), hoursFromNow(endH)]),
    ).then((r) => r.rows[0]);

  beforeAll(async () => {
    const root = new Client({ connectionString: ADMIN_URL });
    await root.connect();
    await root.query(`create database ${dbName}`);
    await root.end();

    const url = new URL(ADMIN_URL);
    url.pathname = `/${dbName}`;
    admin = new Client({ connectionString: url.toString() });
    await admin.connect();
    await admin.query(read('tests', 'auth_stub.sql'));

    // Recreate what the old version of the app left in the database, so the
    // migration is tested the way it runs on the real project.
    await admin.query(`
      create table public.users (uid uuid, email text, name text, phone_number text);
      create table public.parking_spaces (id bigserial primary key, city_name text, no_of_4_wheeler_parking int);
      create table public.bookings (id bigserial primary key, parking_space_id bigint references public.parking_spaces (id));
      insert into public.parking_spaces (city_name, no_of_4_wheeler_parking) values ('Old City', 5);
      insert into auth.users (email) values ('old-user@example.com');
      create function public.old_signup_hook() returns trigger language plpgsql as $$
        begin insert into public.users (uid, email) values (new.id, new.email); return new; end $$;
      create trigger old_signup_hook after insert on auth.users for each row execute function public.old_signup_hook();
    `);

    for (const file of fs.readdirSync(path.join(SQL_DIR, 'migrations')).sort()) {
      const migration = read('migrations', file);
      await admin.query(migration);
      await admin.query(migration); // running each one twice must be harmless
    }
    await admin.query(read('seed.sql'));
    await admin.query(read('seed.sql'));
    pool = new Pool({ connectionString: url.toString(), max: 60 });
    pool.on('error', () => {}); // idle clients closing during teardown

    const users = await admin.query(
      `insert into auth.users (email, raw_user_meta_data) values
         ('a@example.com', '{"full_name":"Asha"}'), ('b@example.com', '{}')
       returning id`,
    );
    [userA, userB] = users.rows.map((r) => r.id);

    spaceId = (
      await admin.query(
        `insert into public.parking_spaces (name, city, capacity_2w, capacity_4w, rate_2w, rate_4w)
         values ('Test Lot', 'Pune', 0, 3, 0, 50) returning id`,
      )
    ).rows[0].id;
    loadLotId = (
      await admin.query(
        `insert into public.parking_spaces (name, city, capacity_2w, capacity_4w, rate_2w, rate_4w)
         values ('Load Test Lot', 'Testville', 1, 1, 0, 0) returning id`,
      )
    ).rows[0].id;
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (admin) await admin.end();
    const root = new Client({ connectionString: ADMIN_URL });
    await root.connect();
    // Closed connections can take a moment to go away on the server side.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        await root.query(`drop database if exists ${dbName}`);
        break;
      } catch (err) {
        if (err.code !== '55006') throw err; // 55006: database is in use
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    await root.end();
  });

  describe('upgrading an existing project', () => {
    test('old tables are kept as legacy_* with their data', async () => {
      const { rows } = await admin.query('select city_name from public.legacy_parking_spaces');
      expect(rows).toEqual([{ city_name: 'Old City' }]);
      const legacy = await admin.query("select count(*)::int as n from pg_tables where schemaname = 'public' and tablename like 'legacy_%'");
      expect(legacy.rows[0].n).toBe(3);
    });

    test('legacy tables are not reachable through the API', async () => {
      await expect(asAnon((c) => c.query('select * from public.legacy_users'))).rejects.toMatchObject({ code: '42501' });
      await expect(asUser(userA, (c) => c.query('select * from public.legacy_bookings'))).rejects.toMatchObject({ code: '42501' });
    });

    test('users who signed up before the upgrade get a profile', async () => {
      const { rows } = await admin.query(
        "select p.id from public.profiles p join auth.users u on u.id = p.id where u.email = 'old-user@example.com'",
      );
      expect(rows).toHaveLength(1);
    });

    test('old sign-up triggers are removed and seed data is not duplicated', async () => {
      const triggers = await admin.query(
        "select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal",
      );
      expect(triggers.rows.map((r) => r.tgname)).toEqual(['on_auth_user_created']);
      const seeded = await admin.query("select count(*)::int as n from public.parking_spaces where name = 'FC Road Multi-level'");
      expect(seeded.rows[0].n).toBe(1);
    });
  });

  describe('profiles', () => {
    test('a profile is created for every new user', async () => {
      const { rows } = await admin.query('select full_name from public.profiles where id = $1', [userA]);
      expect(rows).toEqual([{ full_name: 'Asha' }]);
    });

    test('users can edit their own name but not another user', async () => {
      await asUser(userA, (c) => c.query("update public.profiles set full_name = 'Asha K' where id = $1", [userA]));
      const other = await asUser(userA, (c) =>
        c.query("update public.profiles set full_name = 'hacked' where id = $1", [userB]),
      );
      expect(other.rowCount).toBe(0);
      const { rows } = await admin.query('select id, full_name from public.profiles order by full_name');
      expect(rows.find((r) => r.id === userB).full_name).toBe('');
    });

    test('users cannot change protected profile columns', async () => {
      await expect(
        asUser(userA, (c) => c.query("update public.profiles set created_at = now() where id = $1", [userA])),
      ).rejects.toMatchObject({ code: '42501' });
    });

    test('anonymous visitors cannot read profiles', async () => {
      await expect(asAnon((c) => c.query('select * from public.profiles'))).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('row level security on bookings', () => {
    let bookingA;

    beforeAll(async () => {
      bookingA = await book(userA, spaceId, 200, 202);
    });

    test('users only see their own bookings', async () => {
      const seenByA = await asUser(userA, (c) => c.query('select id from public.bookings'));
      const seenByB = await asUser(userB, (c) => c.query('select id from public.bookings'));
      expect(seenByA.rows.map((r) => r.id)).toContain(bookingA.id);
      expect(seenByB.rows).toHaveLength(0);
    });

    test('bookings cannot be inserted directly, skipping the capacity check', async () => {
      await expect(
        asUser(userB, (c) =>
          c.query(
            `insert into public.bookings (user_id, space_id, vehicle_type, starts_at, ends_at, total_cost)
             values ($1, $2, '4w', now() + interval '1 day', now() + interval '25 hours', 0)`,
            [userB, spaceId],
          ),
        ),
      ).rejects.toMatchObject({ code: '42501' });
    });

    test('bookings cannot be edited directly', async () => {
      await expect(
        asUser(userA, (c) => c.query('update public.bookings set total_cost = 0 where id = $1', [bookingA.id])),
      ).rejects.toMatchObject({ code: '42501' });
    });

    test("a user cannot cancel someone else's booking", async () => {
      await expect(
        asUser(userB, (c) => c.query('select public.cancel_booking($1)', [bookingA.id])),
      ).rejects.toMatchObject({ code: 'PK404' });
    });

    test('the owner can cancel, once', async () => {
      const { rows } = await asUser(userA, (c) => c.query('select * from public.cancel_booking($1)', [bookingA.id]));
      expect(rows[0].status).toBe('cancelled');
      await expect(
        asUser(userA, (c) => c.query('select public.cancel_booking($1)', [bookingA.id])),
      ).rejects.toMatchObject({ code: 'PK404' });
    });

    test('signed-out visitors cannot book', async () => {
      await expect(
        asAnon((c) => c.query("select public.book_spot($1, '4w', now() + interval '1 hour', now() + interval '2 hours')", [spaceId])),
      ).rejects.toMatchObject({ code: '42501' });
    });

    test('the internal occupancy helper is not callable from the API', async () => {
      await expect(
        asUser(userA, (c) => c.query("select public.peak_occupancy($1, '4w', now(), now() + interval '1 hour')", [spaceId])),
      ).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('booking rules', () => {
    test('price is charged per started hour', async () => {
      const booking = await book(userA, spaceId, 300, 302.5); // 2.5 hours at 50/hour
      expect(Number(booking.total_cost)).toBe(150);
    });

    test.each([
      ['a start time in the past', -2, 1],
      ['an end time before the start', 5, 4],
      ['more than 24 hours', 5, 30],
    ])('rejects %s', async (_label, startH, endH) => {
      await expect(book(userA, spaceId, startH, endH)).rejects.toMatchObject({ code: 'PK400' });
    });

    test('rejects a vehicle type the lot has no room for', async () => {
      await expect(book(userA, spaceId, 400, 401, '2w')).rejects.toMatchObject({ code: 'PK409' });
    });

    test('rejects an unknown parking space', async () => {
      await expect(book(userA, 999999, 400, 401)).rejects.toMatchObject({ code: 'PK404' });
    });

    test('capacity counts bookings that overlap at the same moment, not just in the same window', async () => {
      // Capacity is 3. Two bookings at 500-501 and one at 502-503 never exceed 2 at once,
      // so a fourth booking spanning 500-503 still fits; a fifth at 500-501 does not.
      await book(userA, spaceId, 500, 501);
      await book(userB, spaceId, 500, 501);
      await book(userA, spaceId, 502, 503);
      await expect(book(userB, spaceId, 500, 503)).resolves.toBeDefined();
      await expect(book(userA, spaceId, 500, 501)).rejects.toMatchObject({ code: 'PK409' });
      await expect(book(userA, spaceId, 501, 502)).resolves.toBeDefined(); // only 1 active at 501-502
    });

    test('search_spaces reports free spots for a time window', async () => {
      const { rows } = await asAnon((c) =>
        c.query("select * from public.search_spaces($1, $2, $3, 'Test Lot')", ['pune', hoursFromNow(500), hoursFromNow(501)]),
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].id).toBe(spaceId);
      expect(rows[0].available_4w).toBe(0);
    });
  });

  describe('search at scale', () => {
    const window = () => [hoursFromNow(1), hoursFromNow(3)];

    test('the seed creates about 20,000 spaces across 100 cities', async () => {
      const { rows } = await admin.query('select count(*)::int as n, count(distinct city)::int as cities from public.parking_spaces');
      expect(rows[0].cities).toBeGreaterThanOrEqual(100);
      expect(rows[0].n).toBeGreaterThanOrEqual(20000);
    });

    test('list_cities gives each city once with its count', async () => {
      const { rows } = await asAnon((c) => c.query('select * from public.list_cities()'));
      expect(rows.length).toBeGreaterThanOrEqual(100);
      expect(new Set(rows.map((r) => r.city)).size).toBe(rows.length);
      expect(Number(rows.find((r) => r.city === 'Agra').spaces)).toBe(200);
    });

    test('pages through results with a stable total', async () => {
      const [start, end] = window();
      const page1 = await asAnon((c) => c.query('select * from public.search_spaces($1, $2, $3, null, 24, 0)', ['Agra', start, end]));
      const page9 = await asAnon((c) => c.query('select * from public.search_spaces($1, $2, $3, null, 24, 192)', ['Agra', start, end]));
      expect(page1.rows).toHaveLength(24);
      expect(page9.rows).toHaveLength(8);
      expect(Number(page1.rows[0].total_count)).toBe(200);
      const ids = new Set([...page1.rows, ...page9.rows].map((r) => r.id));
      expect(ids.size).toBe(32);
    });

    test('text search matches name or address, and treats % literally', async () => {
      const [start, end] = window();
      const metro = await asAnon((c) => c.query("select * from public.search_spaces('Agra', $1, $2, 'metro', 100)", [start, end]));
      expect(metro.rows).toHaveLength(25);
      expect(metro.rows.every((r) => /metro/i.test(r.name))).toBe(true);
      const literal = await asAnon((c) => c.query("select * from public.search_spaces(null, $1, $2, '100%')", [start, end]));
      expect(literal.rows).toHaveLength(0);
    });

    test('page size is capped at 100', async () => {
      const [start, end] = window();
      const { rows } = await asAnon((c) => c.query('select * from public.search_spaces(null, $1, $2, null, 5000, 0)', [start, end]));
      expect(rows).toHaveLength(100);
    });
  });

  describe('concurrency', () => {
    test('50 simultaneous requests for the last spot produce exactly one booking', async () => {
      const attempts = 50;
      const userIds = (
        await admin.query(
          `insert into auth.users (email)
           select 'load' || g || '@example.com' from generate_series(1, $1) g returning id`,
          [attempts],
        )
      ).rows.map((r) => r.id);

      const results = await Promise.allSettled(userIds.map((id) => book(id, loadLotId, 600, 602)));

      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(succeeded).toHaveLength(1);
      expect(rejected).toHaveLength(attempts - 1);
      expect(rejected.every((r) => r.reason.code === 'PK409')).toBe(true);

      const { rows } = await admin.query(
        "select count(*)::int as n from public.bookings where space_id = $1 and status = 'confirmed'",
        [loadLotId],
      );
      expect(rows[0].n).toBe(1);
    });
  });
});
