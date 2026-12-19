const { HttpError } = require('../lib/errors');

// Validates req[source] against a zod schema and replaces it with the parsed value.
function validate(schema, source = 'body') {
  return function validateMiddleware(req, res, next) {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new HttpError(400, 'Invalid request.', details));
    }
    req.valid = { ...(req.valid || {}), [source]: result.data };
    return next();
  };
}

module.exports = { validate };
