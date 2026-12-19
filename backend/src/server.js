const http = require('node:http');
const { loadConfig, ConfigError } = require('./config/env');
const { createSupabase } = require('./lib/supabase');
const { createApp } = require('./app');
const { createRealtime } = require('./realtime');

let config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(`\n${err.message}\n`);
    process.exit(1);
  }
  throw err;
}

if (process.env.RENDER && !process.env.CORS_ORIGIN) {
  console.warn('CORS_ORIGIN is not set: allowing https://*.onrender.com. Set it to your frontend URL to allow only that site.');
}

const supabase = createSupabase(config);

// One HTTP server carries both the REST API and the WebSocket at /ws,
// so Render (or localhost) only needs a single port.
const server = http.createServer();
const realtime = createRealtime({ server, supabase, corsOrigins: config.corsOrigins });
const app = createApp({ supabase, corsOrigins: config.corsOrigins, logRequests: true, realtime });
server.on('request', app);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${config.port} is already in use. Stop the other server or set PORT in backend/.env.\n`);
    process.exit(1);
  }
  throw err;
});

server.listen(config.port, () => {
  console.log(`AKSN API listening on http://localhost:${config.port} (WebSocket: ws://localhost:${config.port}/ws)`);
});

// Hosts like Render send SIGTERM before stopping the service; finish open requests first.
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  realtime.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
