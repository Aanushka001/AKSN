require('dotenv').config({ quiet: true });

class ConfigError extends Error {}

// The API must only ever hold the public anon / publishable key. A secret key
// bypasses row level security, so refuse to start with one by mistake.
function isSecretKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  const [, payload] = key.split('.');
  if (!payload) return false;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role === 'service_role';
  } catch {
    return false;
  }
}

// "https://a.com/, https://*.onrender.com" -> ['https://a.com', /^https:\/\/[^/]*\.onrender\.com$/]
// Trailing slashes are dropped (browsers never send them) and * matches any
// part of a host name, so Render's generated names (aksn-web-x1y2) still match.
function parseOrigins(value) {
  return value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((origin) => {
      if (origin === '*') return '*';
      if (!origin.includes('*')) return origin;
      const pattern = origin
        .split('*')
        .map((part) => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&'))
        .join('[^/]*');
      return new RegExp(`^${pattern}$`);
    });
}

// Locally the Vite dev server; on Render (which sets RENDER=true) any *.onrender.com
// site, so a forgotten CORS_ORIGIN doesn't block the deployed frontend.
function defaultCorsOrigin(env) {
  return env.RENDER ? 'https://*.onrender.com' : 'http://localhost:5173';
}

function loadConfig(env = process.env) {
  const url = (env.SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_ANON_KEY || '').trim();
  const problems = [];

  if (!url || url.includes('your-project-ref')) {
    problems.push('SUPABASE_URL is not set');
  } else if (!/^https?:\/\/.+/.test(url)) {
    problems.push('SUPABASE_URL must start with https://');
  }

  if (!key || key === 'your-anon-key') {
    problems.push('SUPABASE_ANON_KEY is not set');
  } else if (isSecretKey(key)) {
    problems.push('SUPABASE_ANON_KEY is a secret (service_role) key; use the anon / publishable key instead');
  }

  if (problems.length > 0) {
    throw new ConfigError(`Missing or invalid environment variables: ${problems.join('; ')}. See backend/.env.example.`);
  }

  return {
    port: Number(env.PORT) || 5000,
    supabaseUrl: url,
    supabaseAnonKey: key,
    corsOrigins: parseOrigins(env.CORS_ORIGIN || defaultCorsOrigin(env)),
  };
}

module.exports = { loadConfig, parseOrigins, ConfigError };
