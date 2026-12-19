const { HttpError } = require('../lib/errors');

// Verifies the Supabase access token sent by the frontend.
// On success sets req.user and req.db (a Supabase client acting as that user).
function requireAuth({ publicClient, clientForUser }) {
  return async function requireAuthMiddleware(req, res, next) {
    try {
      const header = req.get('authorization') || '';
      const [scheme, token] = header.split(' ');
      if (scheme !== 'Bearer' || !token) {
        throw new HttpError(401, 'Missing access token.');
      }

      const { data, error } = await publicClient.auth.getUser(token);
      if (error || !data?.user) {
        throw new HttpError(401, 'Invalid or expired access token.');
      }

      req.user = data.user;
      req.db = clientForUser(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { requireAuth };
