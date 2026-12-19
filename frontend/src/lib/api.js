import { supabase } from './supabase';

// Accepts "https://aksn-api.onrender.com", "aksn-api.onrender.com" or a trailing slash.
export function normalizeApiUrl(value) {
  let url = (value || '').trim().replace(/\/+$/, '');
  if (!url) return 'http://localhost:5000';
  if (!/^https?:\/\//.test(url)) url = `https://${url}`;
  return url;
}

export const API_URL = normalizeApiUrl(import.meta.env.VITE_API_URL);

// http://host -> ws://host/ws, https://host -> wss://host/ws
export const toWebSocketUrl = (apiUrl) => `${apiUrl.replace(/^http/, 'ws')}/ws`;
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

export const PAGE_SIZE = 24;

// [{ city, spaces }]
export const getCities = () => api('/api/spaces/cities');

export function searchSpaces({ city, query, start, end, page = 1, pageSize = PAGE_SIZE }) {
  const params = new URLSearchParams({ start: start.toISOString(), end: end.toISOString(), page, pageSize });
  if (city) params.set('city', city);
  if (query) params.set('q', query);
  return api(`/api/spaces?${params}`);
}

export const createBooking = (booking) => api('/api/bookings', { method: 'POST', body: booking, auth: true });
export const getMyBookings = () => api('/api/bookings', { auth: true });
export const cancelBooking = (id) => api(`/api/bookings/${id}/cancel`, { method: 'POST', auth: true });
export const getProfile = () => api('/api/me', { auth: true });
export const updateProfile = (changes) => api('/api/me', { method: 'PUT', body: changes, auth: true });
