const http = require('node:http');
const WebSocket = require('ws');
const request = require('supertest');
const { createApp } = require('../src/app');
const { createRealtime, isOriginAllowed } = require('../src/realtime');
const { createFakeSupabase } = require('./helpers/fakeSupabase');

const ORIGIN = 'http://localhost:5173';
const BOOKING = {
  id: 10,
  user_id: 'user-1',
  space_id: 7,
  vehicle_type: '4w',
  starts_at: '2030-01-01T10:00:00Z',
  ends_at: '2030-01-01T12:00:00Z',
  status: 'confirmed',
};

let server;
let realtime;
let fake;
let url;
const sockets = [];

beforeEach(async () => {
  fake = createFakeSupabase({
    users: {
      'valid-token': { id: 'user-1', email: 'a@example.com' },
      'other-token': { id: 'user-2', email: 'b@example.com' },
    },
  });
  server = http.createServer();
  realtime = createRealtime({ server, supabase: fake.supabase, corsOrigins: [ORIGIN] });
  server.on('request', createApp({ supabase: fake.supabase, corsOrigins: [ORIGIN], realtime }));
  await new Promise((resolve) => server.listen(0, resolve));
  url = `ws://localhost:${server.address().port}/ws`;
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate();
  realtime.close();
  await new Promise((resolve) => server.close(resolve));
});

// Opens a socket and collects every message it receives.
function connect(origin = ORIGIN) {
  const socket = new WebSocket(url, { origin });
  sockets.push(socket);
  socket.received = [];
  socket.on('message', (raw) => socket.received.push(JSON.parse(raw.toString())));
  return new Promise((resolve, reject) => {
    socket.on('open', () => resolve(socket));
    socket.on('error', reject);
  });
}

function waitFor(socket, predicate, timeoutMs = 2000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const found = socket.received.find(predicate);
      if (found) return resolve(found);
      if (Date.now() - started > timeoutMs) return reject(new Error('timed out waiting for message'));
      setTimeout(check, 10);
    };
    check();
  });
}

async function signIn(socket, token) {
  socket.send(JSON.stringify({ type: 'auth', token }));
  return waitFor(socket, (m) => m.type === 'auth');
}

test('says hello and answers ping', async () => {
  const socket = await connect();
  await waitFor(socket, (m) => m.type === 'hello');
  socket.send(JSON.stringify({ type: 'ping' }));
  await waitFor(socket, (m) => m.type === 'pong');
});

test('accepts a valid token and rejects a bad one', async () => {
  const good = await connect();
  expect(await signIn(good, 'valid-token')).toMatchObject({ ok: true, signedIn: true });
  const bad = await connect();
  expect(await signIn(bad, 'nope')).toMatchObject({ ok: false, signedIn: false });
});

test('a new booking reaches every browser, and the booking itself only its owner', async () => {
  fake.results.rpc.book_spot = { data: BOOKING, error: null };
  const owner = await connect();
  const other = await connect();
  const guest = await connect();
  await signIn(owner, 'valid-token');
  await signIn(other, 'other-token');

  const res = await request(server)
    .post('/api/bookings')
    .set('Authorization', 'Bearer valid-token')
    .send({ spaceId: 7, vehicleType: '4w', startsAt: BOOKING.starts_at, endsAt: BOOKING.ends_at });
  expect(res.status).toBe(201);

  const expected = { type: 'availability', change: 'booked', spaceId: 7, vehicleType: '4w' };
  for (const socket of [owner, other, guest]) {
    expect(await waitFor(socket, (m) => m.type === 'availability')).toMatchObject(expected);
  }
  expect(await waitFor(owner, (m) => m.type === 'booking')).toMatchObject({ change: 'booked', booking: { id: 10 } });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(other.received.some((m) => m.type === 'booking')).toBe(false);
  expect(guest.received.some((m) => m.type === 'booking')).toBe(false);
});

test('a cancellation is pushed too', async () => {
  fake.results.rpc.cancel_booking = { data: { ...BOOKING, status: 'cancelled' }, error: null };
  const socket = await connect();
  await request(server).post('/api/bookings/10/cancel').set('Authorization', 'Bearer valid-token').expect(200);
  expect(await waitFor(socket, (m) => m.type === 'availability')).toMatchObject({ change: 'cancelled', spaceId: 7 });
});

test('refuses a WebSocket from a site that is not allowed', async () => {
  await expect(connect('https://evil.example')).rejects.toThrow(/403/);
});

test('isOriginAllowed handles plain origins, patterns, * and non-browsers', () => {
  expect(isOriginAllowed('http://a.com', ['http://a.com'])).toBe(true);
  expect(isOriginAllowed('http://b.com', ['http://a.com'])).toBe(false);
  expect(isOriginAllowed('https://x.onrender.com', [/^https:\/\/[^/]*\.onrender\.com$/])).toBe(true);
  expect(isOriginAllowed('http://b.com', ['*'])).toBe(true);
  expect(isOriginAllowed(undefined, ['http://a.com'])).toBe(true);
});
