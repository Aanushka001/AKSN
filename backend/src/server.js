const { loadConfig, ConfigError } = require('./config/env');
const { createSupabase } = require('./lib/supabase');
const { createApp } = require('./app');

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

const app = createApp({
  supabase: createSupabase(config),
  corsOrigins: config.corsOrigins,
  logRequests: true,
});

const server = app.listen(config.port, () => {
  console.log(`AKSN API listening on port ${config.port}`);
});

// Hosts like Render send SIGTERM before stopping the service; finish open requests first.
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
