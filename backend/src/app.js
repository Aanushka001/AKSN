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

// Builds the Express app. Supabase clients are passed in so tests can use fakes.
function createApp({ supabase, corsOrigins = [], rateLimitPerMinute = 120 }) {
  const app = express();

  app.set('trust proxy', 1); // Render and similar hosts sit behind a proxy
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, methods: ['GET', 'POST', 'PUT'] }));
  app.use(express.json({ limit: '10kb' }));
  app.use(
    '/api',
    rateLimit({ windowMs: 60 * 1000, limit: rateLimitPerMinute, standardHeaders: 'draft-7', legacyHeaders: false }),
  );

  const auth = requireAuth(supabase);

  app.use('/api/health', healthRoutes(supabase));
  app.use('/api/spaces', spaceRoutes(supabase));
  app.use('/api/bookings', auth, bookingRoutes());
  app.use('/api/me', auth, profileRoutes());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
