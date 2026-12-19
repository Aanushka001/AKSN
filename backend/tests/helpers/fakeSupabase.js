// A small stand-in for supabase-js used by the API tests.
// Query builders are chainable and resolve to whatever result the test set up.

function chain(result, calls) {
  const builder = new Proxy(
    {},
    {
      get(target, prop) {
        if (prop === 'then') {
          return (resolve, reject) => Promise.resolve(result).then(resolve, reject);
        }
        return (...args) => {
          calls.push([prop, ...args]);
          return builder;
        };
      },
    },
  );
  return builder;
}

function createFakeSupabase({ users = { 'valid-token': { id: 'user-1', email: 'a@example.com' } } } = {}) {
  const results = { from: {}, rpc: {} };
  const calls = [];

  function makeClient(label) {
    return {
      label,
      from(table) {
        calls.push([label, 'from', table]);
        return chain(results.from[table] || { data: [], error: null }, calls);
      },
      rpc(fn, args) {
        calls.push([label, 'rpc', fn, args]);
        return chain(results.rpc[fn] || { data: null, error: null }, calls);
      },
      auth: {
        async getUser(token) {
          const user = users[token];
          return user
            ? { data: { user }, error: null }
            : { data: { user: null }, error: { message: 'invalid JWT' } };
        },
      },
    };
  }

  const publicClient = makeClient('public');
  const userTokens = [];

  return {
    supabase: {
      publicClient,
      clientForUser(token) {
        userTokens.push(token);
        return makeClient('user');
      },
    },
    results,
    calls,
    userTokens,
  };
}

module.exports = { createFakeSupabase };
