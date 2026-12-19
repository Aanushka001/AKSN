#!/usr/bin/env node
// Creates sample users and bookings in your Supabase project.
//
//   npm run seed:users
//
// Reads backend/.env. Besides SUPABASE_URL and SUPABASE_ANON_KEY it needs:
//   SUPABASE_SECRET_KEY  secret / service_role key (Project Settings > API Keys).
//                        Only this script uses it. Never set it on Render, never
//                        commit it, never put it in the frontend.
//   SEED_USER_PASSWORD   password given to every sample user (min 8 characters)
// Optional:
//   SEED_USERS             number of users to create (default 50)
//   SEED_BOOKINGS_PER_USER bookings per user (default 3)
//
// Users are created confirmed through the Auth admin API. Bookings are then made
// by signing in as each user and calling book_spot(), so every capacity, price
// and time rule in the database applies. Running it again skips users that
// already exist, so it never doubles up their bookings.

require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env'), quiet: true });
const { createClient } = require('@supabase/supabase-js');

const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Ananya', 'Arjun', 'Diya', 'Ishaan', 'Kavya', 'Krishna', 'Meera', 'Neha',
  'Nikhil', 'Pooja', 'Priya', 'Rahul', 'Riya', 'Rohan', 'Saanvi', 'Sahil', 'Sneha', 'Vihaan',
];
const LAST_NAMES = [
  'Agarwal', 'Bose', 'Chopra', 'Das', 'Desai', 'Gupta', 'Iyer', 'Jain', 'Kapoor', 'Khan',
  'Kumar', 'Mehta', 'Nair', 'Patel', 'Reddy', 'Rao', 'Shah', 'Sharma', 'Singh', 'Verma',
];
const HOUR = 60 * 60 * 1000;

// Small seeded random generator so runs are repeatable.
function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function sampleUser(index) {
  const number = String(index + 1).padStart(3, '0');
  const first = FIRST_NAMES[index % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length];
  return {
    email: `aksn.user${number}@example.com`,
    fullName: `${first} ${last}`,
    phone: `+91 9${String(800000000 + index * 7919).slice(0, 9)}`,
  };
}

// A future slot on the hour: 1 to 14 days ahead, 8:00 to 20:00 local time, 1 to 6 hours long.
function sampleSlot(random, now = new Date()) {
  const start = new Date(now);
  start.setDate(start.getDate() + 1 + Math.floor(random() * 14));
  start.setHours(8 + Math.floor(random() * 12), 0, 0, 0);
  const hours = 1 + Math.floor(random() * 6);
  return { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + hours * HOUR).toISOString() };
}

function isSecretKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role === 'service_role';
  } catch {
    return false;
  }
}

function readConfig(env = process.env) {
  const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SECRET_KEY', 'SEED_USER_PASSWORD'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing in backend/.env: ${missing.join(', ')}`);
  if (!isSecretKey(env.SUPABASE_SECRET_KEY)) {
    throw new Error('SUPABASE_SECRET_KEY must be the secret (sb_secret_...) or service_role key.');
  }
  if (env.SEED_USER_PASSWORD.length < 8) throw new Error('SEED_USER_PASSWORD must be at least 8 characters.');
  return {
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
    secretKey: env.SUPABASE_SECRET_KEY,
    password: env.SEED_USER_PASSWORD,
    users: Math.min(Number(env.SEED_USERS) || 50, 1000),
    bookingsPerUser: Math.min(Number(env.SEED_BOOKINGS_PER_USER) || 3, 20),
  };
}

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

async function ensureUser(admin, user, password) {
  const { error } = await admin.auth.admin.createUser({
    email: user.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: user.fullName },
  });
  if (!error) return 'created';
  if (error.code === 'email_exists' || /already (been )?registered/i.test(error.message)) return 'existing';
  throw new Error(`Could not create ${user.email}: ${error.message}`);
}

async function signInAs(config, user) {
  const auth = createClient(config.url, config.anonKey, clientOptions);
  const { data, error } = await auth.auth.signInWithPassword({ email: user.email, password: config.password });
  if (error) throw new Error(`Could not sign in as ${user.email}: ${error.message}`);
  const db = createClient(config.url, config.anonKey, {
    ...clientOptions,
    global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
  });
  return { db, userId: data.user.id };
}

async function seed(config, log = console.log) {
  const admin = createClient(config.url, config.secretKey, clientOptions);
  const random = rng(20261219);

  const { data: cities, error: citiesError } = await admin.rpc('list_cities');
  if (citiesError) throw new Error(`Could not list cities (did you run the migrations?): ${citiesError.message}`);
  if (!cities.length) throw new Error('No parking spaces found. Run supabase/seed.sql first.');

  const totals = { created: 0, existing: 0, bookings: 0, full: 0 };

  for (let i = 0; i < config.users; i += 1) {
    const user = sampleUser(i);
    const outcome = await ensureUser(admin, user, config.password);
    totals[outcome] += 1;
    if (outcome === 'existing') continue; // already seeded on an earlier run

    const { db, userId } = await signInAs(config, user);
    const { error: profileError } = await db.from('profiles').update({ phone: user.phone }).eq('id', userId);
    if (profileError) throw new Error(`Could not update profile for ${user.email}: ${profileError.message}`);

    for (let b = 0; b < config.bookingsPerUser; b += 1) {
      const city = cities[Math.floor(random() * cities.length)].city;
      const slot = sampleSlot(random);
      const { data: spaces, error: searchError } = await db.rpc('search_spaces', {
        p_city: city,
        p_starts_at: slot.startsAt,
        p_ends_at: slot.endsAt,
        p_limit: 24,
        p_offset: Math.floor(random() * 8) * 24,
      });
      if (searchError) throw new Error(`Search failed: ${searchError.message}`);
      const space = spaces[Math.floor(random() * spaces.length)];
      if (!space) continue;
      const vehicleType = random() < 0.6 ? '2w' : '4w';

      const { error } = await db.rpc('book_spot', {
        p_space_id: space.id,
        p_vehicle_type: vehicleType,
        p_starts_at: slot.startsAt,
        p_ends_at: slot.endsAt,
      });
      if (!error) totals.bookings += 1;
      else if (error.code === 'PK409') totals.full += 1;
      else throw new Error(`Booking failed for ${user.email}: ${error.message}`);
    }

    if ((i + 1) % 10 === 0 || i + 1 === config.users) log(`  ${i + 1}/${config.users} users done`);
  }

  log(
    `Done: ${totals.created} users created, ${totals.existing} already existed, ` +
      `${totals.bookings} bookings made${totals.full ? `, ${totals.full} skipped because the lot was full` : ''}.`,
  );
  log(`Sign in as aksn.user001@example.com with SEED_USER_PASSWORD to see sample bookings.`);
  return totals;
}

if (require.main === module) {
  let config;
  try {
    config = readConfig();
  } catch (err) {
    console.error(`\n${err.message}\nSee the comment at the top of backend/scripts/seed-users.js.\n`);
    process.exit(1);
  }
  console.log(`Seeding ${config.users} users with up to ${config.bookingsPerUser} bookings each…`);
  seed(config).catch((err) => {
    console.error(`\n${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { sampleUser, sampleSlot, readConfig, isSecretKey, rng, seed };
