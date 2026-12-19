const { WebSocketServer } = require('ws');

// Real-time updates over a WebSocket at /ws.
//
// Server -> browser messages (JSON):
//   { type: 'hello' }                                   on connect
//   { type: 'auth', ok: true|false }                    answer to an auth message
//   { type: 'availability', spaceId, vehicleType, startsAt, endsAt, change }
//        sent to everyone when a booking is made ('booked') or cancelled ('cancelled'),
//        so search pages can refresh the free-spot counts they show
//   { type: 'booking', change, booking }                sent only to the booking's owner
//        (every tab where they are signed in), so "My bookings" stays current
//
// Browser -> server messages:
//   { type: 'auth', token }   the Supabase access token; send null to sign out
//   { type: 'ping' }          answered with { type: 'pong' }

const HEARTBEAT_MS = 30_000;
const MAX_MESSAGE_BYTES = 8 * 1024;

function isOriginAllowed(origin, allowed) {
  if (!origin) return true; // not a browser (curl, server-to-server)
  return allowed.some((entry) => entry === '*' || (entry instanceof RegExp ? entry.test(origin) : entry === origin));
}

// The disabled version used in tests and when no HTTP server is attached.
function createNoopRealtime() {
  return { bookingChanged() {}, clientCount: () => 0, close() {} };
}

function createRealtime({ server, supabase, corsOrigins = [], log = console }) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_MESSAGE_BYTES,
    // Same allow-list as CORS: only the app's own sites may open a socket.
    verifyClient: ({ origin }, done) => done(isOriginAllowed(origin, corsOrigins), 403, 'Origin not allowed'),
  });

  function send(socket, message) {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  }

  async function authenticate(socket, token) {
    if (!token) {
      socket.userId = null;
      return send(socket, { type: 'auth', ok: true, signedIn: false });
    }
    try {
      const { data, error } = await supabase.publicClient.auth.getUser(token);
      socket.userId = error || !data?.user ? null : data.user.id;
    } catch {
      socket.userId = null;
    }
    send(socket, { type: 'auth', ok: Boolean(socket.userId), signedIn: Boolean(socket.userId) });
  }

  wss.on('connection', (socket) => {
    socket.isAlive = true;
    socket.userId = null;
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (message?.type === 'auth') authenticate(socket, typeof message.token === 'string' ? message.token : null);
      else if (message?.type === 'ping') send(socket, { type: 'pong' });
    });
    socket.on('error', () => {});
    send(socket, { type: 'hello' });
  });

  // Hosting proxies (Render included) close connections that look idle.
  // Pinging also drops browsers that went away without closing.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  function broadcast(message, filter = () => true) {
    const data = JSON.stringify(message);
    for (const socket of wss.clients) {
      if (socket.readyState === socket.OPEN && filter(socket)) socket.send(data);
    }
  }

  // Called by the booking routes after a booking is created or cancelled.
  function bookingChanged(change, booking) {
    try {
      broadcast({
        type: 'availability',
        change,
        spaceId: booking.space_id,
        vehicleType: booking.vehicle_type,
        startsAt: booking.starts_at,
        endsAt: booking.ends_at,
      });
      broadcast({ type: 'booking', change, booking }, (socket) => socket.userId === booking.user_id);
    } catch (err) {
      log.error('[realtime] broadcast failed', err);
    }
  }

  return {
    bookingChanged,
    clientCount: () => wss.clients.size,
    close() {
      clearInterval(heartbeat);
      for (const socket of wss.clients) socket.terminate();
      wss.close();
    },
  };
}

module.exports = { createRealtime, createNoopRealtime, isOriginAllowed };
