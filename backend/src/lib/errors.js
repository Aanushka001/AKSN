class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Error codes raised by the SQL functions (see the migration) mapped to HTTP.
const DB_CODE_TO_STATUS = {
  PK400: 400,
  PK401: 401,
  PK404: 404,
  PK409: 409,
  PGRST116: 404, // .single() found no row
};

function fromSupabaseError(error) {
  const status = DB_CODE_TO_STATUS[error.code];
  if (status) {
    return new HttpError(status, error.message);
  }
  const wrapped = new HttpError(500, 'Database request failed.');
  wrapped.cause = error;
  return wrapped;
}

// Throws an HttpError if a Supabase call returned an error, otherwise returns data.
function unwrap({ data, error }) {
  if (error) throw fromSupabaseError(error);
  return data;
}

module.exports = { HttpError, fromSupabaseError, unwrap };
