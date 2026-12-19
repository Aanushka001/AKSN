const request = require('supertest');
const { createApp } = require('../src/app');
const { loadConfig, parseOrigins } = require('../src/config/env');
const { createFakeSupabase } = require('./helpers/fakeSupabase');

function setup() {
  const fake = createFakeSupabase();
  const app = createApp({ supabase: fake.supabase, corsOrigins: ['http://localhost:5173'] });
  return { app, ...fake };
}

const AUTH = { Authorization: 'Bearer valid-token' };
const future = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString();

describe('config', () => {
  test('fails fast when Supabase settings are missing', () => {
    expect(() => loadConfig({})).toThrow(/SUPABASE_URL is not set; SUPABASE_ANON_KEY is not set/);
  });

  test('treats the .env.example placeholders as missing', () => {
    expect(() => loadConfig({ SUPABASE_URL: 'https://your-project-ref.supabase.co', SUPABASE_ANON_KEY: 'your-anon-key' })).toThrow(
      /not set/,
    );
  });

  test('refuses a service_role key', () => {
    const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
    const env = { SUPABASE_URL: 'https://abc.supabase.co' };
    expect(() => loadConfig({ ...env, SUPABASE_ANON_KEY: `x.${payload}.y` })).toThrow(/secret/);
    expect(() => loadConfig({ ...env, SUPABASE_ANON_KEY: 'sb_secret_abc' })).toThrow(/secret/);
    expect(() => loadConfig({ ...env, SUPABASE_ANON_KEY: 'sb_publishable_abc' })).not.toThrow();
  });

  test('parses a comma separated list of CORS origins', () => {
    const config = loadConfig({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'y', CORS_ORIGIN: 'http://a.com, http://b.com' });
    expect(config.corsOrigins).toEqual(['http://a.com', 'http://b.com']);
  });

  test('defaults to localhost, or to *.onrender.com on Render', () => {
    const env = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'y' };
    expect(loadConfig(env).corsOrigins).toEqual(['http://localhost:5173']);
    const [pattern] = loadConfig({ ...env, RENDER: 'true' }).corsOrigins;
    expect(pattern.test('https://aksn-2.onrender.com')).toBe(true);
    expect(pattern.test('https://evil.example')).toBe(false);
  });

  test('drops trailing slashes and turns * into a host pattern', () => {
    const [plain, pattern] = parseOrigins('https://aksn-web.onrender.com/, https://aksn-web*.onrender.com');
    expect(plain).toBe('https://aksn-web.onrender.com');
    expect(pattern.test('https://aksn-web-x1y2.onrender.com')).toBe(true);
    expect(pattern.test('https://aksn-web.onrender.com')).toBe(true);
    expect(pattern.test('https://evil.com/aksn-web.onrender.com')).toBe(false);
    expect(pattern.test('https://other.onrender.com')).toBe(false);
  });
});

describe('GET /api/health', () => {
  test('reports ok when the database answers', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
  });

  test('stays 200 but reports degraded when the database fails, so Render keeps the deploy', async () => {
    const { app, results } = setup();
    results.from.parking_spaces = { data: null, error: { message: 'down' } };
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'degraded', database: 'unreachable' });
  });
});

describe('parking spaces', () => {
  test('lists cities with their number of spaces', async () => {
    const { app, results } = setup();
    results.rpc.list_cities = { data: [{ city: 'Delhi', spaces: '200' }, { city: 'Pune', spaces: 203 }], error: null };
    const res = await request(app).get('/api/spaces/cities');
    expect(res.body).toEqual([{ city: 'Delhi', spaces: 200 }, { city: 'Pune', spaces: 203 }]);
  });

  test('search passes city, text, time window and page to search_spaces', async () => {
    const { app, results, calls } = setup();
    results.rpc.search_spaces = { data: [{ id: 1, name: 'Lot', available_4w: 3, total_count: 57 }], error: null };
    const start = future(1);
    const end = future(3);
    const res = await request(app).get('/api/spaces').query({ city: 'Pune', q: 'metro', start, end, page: 3, pageSize: 10 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 3, pageSize: 10, total: 57, spaces: [{ id: 1, name: 'Lot', available_4w: 3 }] });
    expect(res.body.spaces[0]).not.toHaveProperty('total_count');
    const rpcCall = calls.find((c) => c[1] === 'rpc');
    expect(rpcCall).toEqual([
      'public',
      'rpc',
      'search_spaces',
      { p_city: 'Pune', p_starts_at: start, p_ends_at: end, p_query: 'metro', p_limit: 10, p_offset: 20 },
    ]);
  });

  test('search reports zero results', async () => {
    const { app, results } = setup();
    results.rpc.search_spaces = { data: [], error: null };
    const res = await request(app).get('/api/spaces').query({ q: 'nothing here' });
    expect(res.body).toMatchObject({ total: 0, spaces: [], page: 1, pageSize: 24 });
  });

  test('search rejects an oversized page', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/spaces').query({ pageSize: 500 });
    expect(res.status).toBe(400);
  });

  test('search rejects an end time before the start time', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/spaces').query({ start: future(3), end: future(1) });
    expect(res.status).toBe(400);
  });

  test('returns 404 for an unknown space', async () => {
    const { app, results } = setup();
    results.from.parking_spaces = { data: null, error: null };
    const res = await request(app).get('/api/spaces/999');
    expect(res.status).toBe(404);
  });
});

describe('authentication', () => {
  test('rejects requests without a token', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/bookings');
    expect(res.status).toBe(401);
  });

  test('rejects an invalid token', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/bookings').set('Authorization', 'Bearer forged');
    expect(res.status).toBe(401);
  });

  test('queries run as the signed-in user, not with a shared client', async () => {
    const { app, userTokens, calls } = setup();
    const res = await request(app).get('/api/bookings').set(AUTH);
    expect(res.status).toBe(200);
    expect(userTokens).toEqual(['valid-token']);
    expect(calls).toContainEqual(['user', 'from', 'bookings']);
  });
});

describe('POST /api/bookings', () => {
  const body = () => ({ spaceId: 1, vehicleType: '4w', startsAt: future(1), endsAt: future(3) });

  test('creates a booking through book_spot', async () => {
    const { app, results, calls } = setup();
    results.rpc.book_spot = { data: { id: 10, status: 'confirmed' }, error: null };
    const payload = body();
    const res = await request(app).post('/api/bookings').set(AUTH).send(payload);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 10, status: 'confirmed' });
    expect(calls).toContainEqual([
      'user',
      'rpc',
      'book_spot',
      { p_space_id: 1, p_vehicle_type: '4w', p_starts_at: payload.startsAt, p_ends_at: payload.endsAt },
    ]);
  });

  test('returns 409 when the lot is full', async () => {
    const { app, results } = setup();
    results.rpc.book_spot = { data: null, error: { code: 'PK409', message: 'No spots left for that time.' } };
    const res = await request(app).post('/api/bookings').set(AUTH).send(body());
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('No spots left for that time.');
  });

  test('validates the request body', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/bookings')
      .set(AUTH)
      .send({ spaceId: 'abc', vehicleType: 'truck', startsAt: 'tomorrow', endsAt: future(1) });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.field)).toEqual(expect.arrayContaining(['spaceId', 'vehicleType', 'startsAt']));
  });

  test('hides unexpected database errors', async () => {
    const { app, results } = setup();
    results.rpc.book_spot = { data: null, error: { code: '42P01', message: 'relation does not exist' } };
    const res = await request(app).post('/api/bookings').set(AUTH).send(body());
    expect(res.status).toBe(500);
    expect(res.body.error).not.toMatch(/relation/);
  });

  test('rejects malformed JSON', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/bookings')
      .set(AUTH)
      .set('Content-Type', 'application/json')
      .send('{"spaceId": ');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/bookings/:id/cancel', () => {
  test('maps a missing booking to 404', async () => {
    const { app, results } = setup();
    results.rpc.cancel_booking = { data: null, error: { code: 'PK404', message: 'Booking not found or can no longer be cancelled.' } };
    const res = await request(app).post('/api/bookings/5/cancel').set(AUTH);
    expect(res.status).toBe(404);
  });
});

describe('/api/me', () => {
  test('returns the profile with the email from the token', async () => {
    const { app, results } = setup();
    results.from.profiles = { data: { id: 'user-1', full_name: 'Asha', phone: null, created_at: 'x' }, error: null };
    const res = await request(app).get('/api/me').set(AUTH);
    expect(res.body).toEqual({ id: 'user-1', fullName: 'Asha', phone: null, createdAt: 'x', email: 'a@example.com' });
  });

  test('rejects an invalid phone number', async () => {
    const { app } = setup();
    const res = await request(app).put('/api/me').set(AUTH).send({ phone: 'call me' });
    expect(res.status).toBe(400);
  });

  test('allows clearing the phone number', async () => {
    const { app, results, calls } = setup();
    results.from.profiles = { data: { id: 'user-1', full_name: 'Asha', phone: null }, error: null };
    const res = await request(app).put('/api/me').set(AUTH).send({ phone: '' });
    expect(res.status).toBe(200);
    expect(calls).toContainEqual(['update', { phone: null }]);
  });
});

test('unknown routes return 404 JSON', async () => {
  const { app } = setup();
  const res = await request(app).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body.error).toMatch(/No route/);
});

describe('CORS', () => {
  test('allows an origin matching a * pattern', async () => {
    const app = createApp({ supabase: createFakeSupabase().supabase, corsOrigins: parseOrigins('https://aksn-web*.onrender.com') });
    const ok = await request(app).get('/api/health').set('Origin', 'https://aksn-web-ab12.onrender.com');
    expect(ok.headers['access-control-allow-origin']).toBe('https://aksn-web-ab12.onrender.com');
    const blocked = await request(app).get('/api/health').set('Origin', 'https://elsewhere.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
