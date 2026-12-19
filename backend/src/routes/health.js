const { Router } = require('express');

const DB_TIMEOUT_MS = 5000;

// Render's health check only needs to know the process is up, so this always
// answers 200 (a 503 here makes Render fail the whole deploy). The small
// database query is reported in the body, and keeps a free Supabase project
// from being paused for inactivity when the keep-alive job pings it.
function healthRoutes({ publicClient }) {
  const router = Router();

  router.get('/', async (req, res) => {
    let database = 'ok';
    try {
      const query = publicClient.from('parking_spaces').select('id').limit(1);
      const timeout = new Promise((resolve) =>
        setTimeout(() => resolve({ error: { message: 'timeout' } }), DB_TIMEOUT_MS).unref(),
      );
      const { error } = await Promise.race([query, timeout]);
      if (error) database = 'unreachable';
    } catch {
      database = 'unreachable';
    }
    res.status(200).json({
      status: database === 'ok' ? 'ok' : 'degraded',
      database,
      time: new Date().toISOString(),
    });
  });

  return router;
}

module.exports = { healthRoutes };
