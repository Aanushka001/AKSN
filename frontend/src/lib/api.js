import { demoMode, supabase } from './supabase';
import { demoApi } from './demo';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const SLOW_AFTER_MS = 4000;

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Free hosting puts the API to sleep when idle. If a request is slow we tell
// the UI so it can explain the wait instead of looking broken.
let slowRequests = 0;
function setSlow(delta) {
  slowRequests += delta;
  window.dispatchEvent(new CustomEvent('api-slow', { detail: slowRequests > 0 }));
}

export async function api(path, { method = 'GET', body, auth = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (auth) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new ApiError(401, 'Please sign in first.');
    headers.Authorization = `Bearer ${token}`;
  }

  let markedSlow = false;
  const timer = setTimeout(() => {
    markedSlow = true;
    setSlow(1);
  }, SLOW_AFTER_MS);

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
    if (markedSlow) setSlow(-1);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error || `Request failed (${response.status}).`, data?.details);
  }
  return data;
}

const realApi = {
  getCities: () => api('/api/spaces/cities'),
  searchSpaces({ city, start, end }) {
    const params = new URLSearchParams({ start: start.toISOString(), end: end.toISOString() });
    if (city) params.set('city', city);
    return api(`/api/spaces?${params}`);
  },
  createBooking: (booking) => api('/api/bookings', { method: 'POST', body: booking, auth: true }),
  getMyBookings: () => api('/api/bookings', { auth: true }),
  cancelBooking: (id) => api(`/api/bookings/${id}/cancel`, { method: 'POST', auth: true }),
  getProfile: () => api('/api/me', { auth: true }),
  updateProfile: (changes) => api('/api/me', { method: 'PUT', body: changes, auth: true }),
};

// Pages import these; in demo mode they're answered in the browser instead.
const source = demoMode ? demoApi : realApi;
export const getCities = (...args) => source.getCities(...args);
export const searchSpaces = (...args) => source.searchSpaces(...args);
export const createBooking = (...args) => source.createBooking(...args);
export const getMyBookings = (...args) => source.getMyBookings(...args);
export const cancelBooking = (...args) => source.cancelBooking(...args);
export const getProfile = (...args) => source.getProfile(...args);
export const updateProfile = (...args) => source.updateProfile(...args);
