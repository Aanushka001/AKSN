const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const { requireAuth } = require('./middleware/requireAuth');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { healthRoutes } = require('./routes/health');
const { spaceRoutes } = require('./routes/spaces');
const { bookingRoutes } = require('./routes/bookings');
const { profileRoutes } = require('./routes/profile');
const { createNoopRealtime } = require('./realtime');

// Builds the Express app. Supabase clients are passed in so tests can use fakes.
function createApp({
  supabase,
  corsOrigins = [],
  rateLimitPerMinute = 120,
  logRequests = false,
  realtime = createNoopRealtime(),
}) {
  const app = express();

  if (logRequests) {
    app.use((req, res, next) => {
      const started = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(0)}ms`);
      });
      next();
    });
  }

  app.set('trust proxy', 1); // Render and similar hosts sit behind a proxy
  app.use(helmet());
  const allowAll = corsOrigins.includes('*');
  app.use(cors({ origin: allowAll ? '*' : corsOrigins, methods: ['GET', 'POST', 'PUT'] }));
  app.use(express.json({ limit: '10kb' }));
  app.use(
    '/api',
    rateLimit({ windowMs: 60 * 1000, limit: rateLimitPerMinute, standardHeaders: 'draft-7', legacyHeaders: false }),
  );

  const auth = requireAuth(supabase);

  // A friendly answer for anyone who opens the API's URL in a browser.
  app.get('/', (req, res) => res.json({ name: 'AKSN API', health: '/api/health', websocket: '/ws' }));
  app.use('/api/health', healthRoutes(supabase));
  app.use('/api/spaces', spaceRoutes(supabase));
  app.use('/api/bookings', auth, bookingRoutes({ realtime }));
  app.use('/api/me', auth, profileRoutes());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
