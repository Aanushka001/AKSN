// In-browser stand-in for Supabase Auth and the AKSN API, used in demo mode.
// Data lives in localStorage, so it survives a page reload in this browser only.
// The booking rules mirror the database functions in supabase/migrations.

import { billableHours } from './time';

const STORAGE_KEY = 'aksn-demo-v1';
const HOUR = 60 * 60 * 1000;

const SPACES = [
  { id: 1, name: 'Phoenix Marketcity Parking', city: 'Mumbai', address: 'LBS Marg, Kurla West', capacity_2w: 120, capacity_4w: 60, rate_2w: 20, rate_4w: 60 },
  { id: 2, name: 'Bandra Kurla Complex P2', city: 'Mumbai', address: 'G Block, BKC', capacity_2w: 80, capacity_4w: 40, rate_2w: 25, rate_4w: 80 },
  { id: 3, name: 'FC Road Multi-level', city: 'Pune', address: 'Fergusson College Road, Shivajinagar', capacity_2w: 150, capacity_4w: 30, rate_2w: 10, rate_4w: 40 },
  { id: 4, name: 'Hinjewadi Phase 1 Lot', city: 'Pune', address: 'Rajiv Gandhi Infotech Park', capacity_2w: 200, capacity_4w: 90, rate_2w: 10, rate_4w: 30 },
  { id: 5, name: 'MG Road Metro Parking', city: 'Bengaluru', address: 'MG Road, near metro station', capacity_2w: 60, capacity_4w: 25, rate_2w: 20, rate_4w: 50 },
  { id: 6, name: 'Koramangala 5th Block', city: 'Bengaluru', address: '80 Feet Road, Koramangala', capacity_2w: 90, capacity_4w: 35, rate_2w: 15, rate_4w: 45 },
  { id: 7, name: 'Connaught Place Palika', city: 'Delhi', address: 'Palika Bazaar, Connaught Place', capacity_2w: 100, capacity_4w: 70, rate_2w: 20, rate_4w: 60 },
  { id: 8, name: 'Saket Select City Walk', city: 'Delhi', address: 'Press Enclave Road, Saket', capacity_2w: 70, capacity_4w: 3, rate_2w: 30, rate_4w: 80 },
];

export class DemoError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

function emptyState() {
  return { users: [], session: null, bookings: [], nextBookingId: 1 };
}

let memoryState = null;

function load() {
  if (memoryState) return memoryState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    memoryState = raw ? { ...emptyState(), ...JSON.parse(raw) } : emptyState();
  } catch {
    memoryState = emptyState();
  }
  return memoryState;
}

function save(state) {
  memoryState = state;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing or storage full: keep working in memory.
  }
}

export function resetDemo() {
  memoryState = emptyState();
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

// Small delays make loading states visible, like a real network. None in tests.
const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, import.meta.env.MODE === 'test' ? 0 : ms));

// ---------------------------------------------------------------------------
// Availability, same rules as peak_occupancy() in the database
// ---------------------------------------------------------------------------

// Simulated cars parked by other people, so the demo doesn't look empty.
// Deterministic per space, vehicle type and hour.
function backgroundOccupancy(space, type, start, end) {
  const capacity = type === '2w' ? space.capacity_2w : space.capacity_4w;
  let peak = 0;
  for (let t = Math.floor(start / HOUR) * HOUR; t < end; t += HOUR) {
    const hour = new Date(t).getHours();
    const busy = hour >= 9 && hour <= 20 ? 0.55 : 0.15;
    const noise = ((space.id * 31 + hour * 17 + (type === '2w' ? 7 : 3)) % 20) / 100;
    peak = Math.max(peak, Math.floor(capacity * (busy + noise)));
  }
  return Math.min(peak, capacity);
}

export function peakOccupancy(bookings, spaceId, type, start, end) {
  const overlapping = bookings.filter(
    (b) =>
      b.space_id === spaceId &&
      b.vehicle_type === type &&
      b.status === 'confirmed' &&
      new Date(b.starts_at) < end &&
      new Date(b.ends_at) > start,
  );
  const instants = [start, ...overlapping.map((b) => new Date(b.starts_at)).filter((t) => t > start)];
  let peak = 0;
  for (const t of instants) {
    const active = overlapping.filter((b) => new Date(b.starts_at) <= t && new Date(b.ends_at) > t).length;
    peak = Math.max(peak, active);
  }
  return peak;
}

function available(state, space, type, start, end) {
  const capacity = type === '2w' ? space.capacity_2w : space.capacity_4w;
  const taken = backgroundOccupancy(space, type, start.getTime(), end.getTime()) + peakOccupancy(state.bookings, space.id, type, start, end);
  return Math.max(capacity - taken, 0);
}

// ---------------------------------------------------------------------------
// Auth, shaped like the parts of supabase.auth the app uses
// ---------------------------------------------------------------------------

const listeners = new Set();

function notify(session) {
  listeners.forEach((fn) => fn(session ? 'SIGNED_IN' : 'SIGNED_OUT', session));
}

function sessionFor(user) {
  return { access_token: `demo-${user.id}`, user: { id: user.id, email: user.email, user_metadata: { full_name: user.full_name } } };
}

function currentUser() {
  const state = load();
  const id = state.session?.userId;
  const user = state.users.find((u) => u.id === id);
  if (!user) throw new DemoError(401, 'Please sign in first.');
  return user;
}

export const demoAuth = {
  async getSession() {
    const state = load();
    const user = state.users.find((u) => u.id === state.session?.userId);
    return { data: { session: user ? sessionFor(user) : null }, error: null };
  },

  onAuthStateChange(callback) {
    listeners.add(callback);
    return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
  },

  async signUp({ email, password, options }) {
    await delay();
    const state = load();
    const normalized = email.trim().toLowerCase();
    if (password.length < 8) return { data: {}, error: new DemoError(400, 'Password should be at least 8 characters.') };
    if (state.users.some((u) => u.email === normalized)) {
      return { data: {}, error: new DemoError(400, 'An account with this email already exists. Sign in instead.') };
    }
    const user = {
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      email: normalized,
      password, // demo only, never leaves this browser
      full_name: options?.data?.full_name || '',
      phone: null,
      created_at: new Date().toISOString(),
    };
    save({ ...state, users: [...state.users, user], session: { userId: user.id } });
    const session = sessionFor(user);
    notify(session);
    return { data: { session, user: session.user }, error: null };
  },

  async signInWithPassword({ email, password }) {
    await delay();
    const state = load();
    const user = state.users.find((u) => u.email === email.trim().toLowerCase() && u.password === password);
    if (!user) return { data: {}, error: new DemoError(400, 'Invalid login credentials.') };
    save({ ...state, session: { userId: user.id } });
    const session = sessionFor(user);
    notify(session);
    return { data: { session, user: session.user }, error: null };
  },

  async signOut() {
    save({ ...load(), session: null });
    notify(null);
    return { error: null };
  },
};

// ---------------------------------------------------------------------------
// API, same responses as the Express API
// ---------------------------------------------------------------------------

export const demoApi = {
  async getCities() {
    await delay(100);
    return [...new Set(SPACES.map((s) => s.city))].sort((a, b) => a.localeCompare(b));
  },

  async searchSpaces({ city, start, end }) {
    await delay();
    if (!(end > start)) throw new DemoError(400, 'End time must be after start time.');
    const state = load();
    const spaces = SPACES.filter((s) => !city || s.city.toLowerCase() === city.toLowerCase()).map((s) => ({
      ...s,
      available_2w: available(state, s, '2w', start, end),
      available_4w: available(state, s, '4w', start, end),
    }));
    return { startsAt: start.toISOString(), endsAt: end.toISOString(), spaces };
  },

  async createBooking({ spaceId, vehicleType, startsAt, endsAt }) {
    await delay(400);
    const user = currentUser();
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (!['2w', '4w'].includes(vehicleType)) throw new DemoError(400, 'Vehicle type must be 2w or 4w.');
    if (!(end > start)) throw new DemoError(400, 'End time must be after start time.');
    if (start < new Date(Date.now() - 5 * 60 * 1000)) throw new DemoError(400, 'Bookings must start in the future.');
    if (end - start > 24 * HOUR) throw new DemoError(400, 'A booking can be at most 24 hours long.');

    const space = SPACES.find((s) => s.id === spaceId);
    if (!space) throw new DemoError(404, 'Parking space not found.');

    const state = load();
    if (available(state, space, vehicleType, start, end) <= 0) throw new DemoError(409, 'No spots left for that time.');

    const rate = vehicleType === '2w' ? space.rate_2w : space.rate_4w;
    const booking = {
      id: state.nextBookingId,
      user_id: user.id,
      space_id: space.id,
      vehicle_type: vehicleType,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      total_cost: (billableHours(start, end) * rate).toFixed(2),
      status: 'confirmed',
      created_at: new Date().toISOString(),
      cancelled_at: null,
    };
    save({ ...state, bookings: [...state.bookings, booking], nextBookingId: state.nextBookingId + 1 });
    return booking;
  },

  async getMyBookings() {
    await delay();
    const user = currentUser();
    return load()
      .bookings.filter((b) => b.user_id === user.id)
      .sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at))
      .map((b) => {
        const space = SPACES.find((s) => s.id === b.space_id);
        return { ...b, space: space && { id: space.id, name: space.name, city: space.city, address: space.address } };
      });
  },

  async cancelBooking(id) {
    await delay();
    const user = currentUser();
    const state = load();
    const booking = state.bookings.find(
      (b) => b.id === id && b.user_id === user.id && b.status === 'confirmed' && new Date(b.ends_at) > new Date(),
    );
    if (!booking) throw new DemoError(404, 'Booking not found or can no longer be cancelled.');
    const updated = { ...booking, status: 'cancelled', cancelled_at: new Date().toISOString() };
    save({ ...state, bookings: state.bookings.map((b) => (b.id === id ? updated : b)) });
    return updated;
  },

  async getProfile() {
    await delay(150);
    const user = currentUser();
    return { id: user.id, fullName: user.full_name, phone: user.phone, createdAt: user.created_at, email: user.email };
  },

  async updateProfile({ fullName, phone }) {
    await delay();
    const user = currentUser();
    if (fullName !== undefined && fullName.length > 100) throw new DemoError(400, 'Name is too long.');
    if (phone && !/^[0-9+() -]{7,20}$/.test(phone)) throw new DemoError(400, 'Enter a valid phone number');
    const updated = {
      ...user,
      ...(fullName !== undefined && { full_name: fullName }),
      ...(phone !== undefined && { phone: phone || null }),
    };
    const state = load();
    save({ ...state, users: state.users.map((u) => (u.id === user.id ? updated : u)) });
    return { id: updated.id, fullName: updated.full_name, phone: updated.phone, createdAt: updated.created_at, email: updated.email };
  },
};
