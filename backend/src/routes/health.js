const { Router } = require('express');

// Also used by the keep-alive job: the small query keeps a free Supabase
// project from being paused for inactivity.
function healthRoutes({ publicClient }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { error } = await publicClient.from('parking_spaces').select('id').limit(1);
    res.status(error ? 503 : 200).json({
      status: error ? 'degraded' : 'ok',
      database: error ? 'unreachable' : 'ok',
      time: new Date().toISOString(),
    });
  });

  return router;
}

module.exports = { healthRoutes };
