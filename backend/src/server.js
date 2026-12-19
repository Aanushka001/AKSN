const { loadConfig } = require('./config/env');
const { createSupabase } = require('./lib/supabase');
const { createApp } = require('./app');

const config = loadConfig();
const app = createApp({
  supabase: createSupabase(config),
  corsOrigins: config.corsOrigins,
});

app.listen(config.port, () => {
  console.log(`AKSN API listening on port ${config.port}`);
});
