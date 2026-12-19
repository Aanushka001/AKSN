const { createClient } = require('@supabase/supabase-js');

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

// The API only ever uses the anon key. Requests made on behalf of a user carry
// that user's access token, so Postgres row level security applies to them.
// The service role key is never needed here.
function createSupabase({ supabaseUrl, supabaseAnonKey }) {
  const publicClient = createClient(supabaseUrl, supabaseAnonKey, clientOptions);

  function clientForUser(accessToken) {
    return createClient(supabaseUrl, supabaseAnonKey, {
      ...clientOptions,
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
  }

  return { publicClient, clientForUser };
}

module.exports = { createSupabase };
