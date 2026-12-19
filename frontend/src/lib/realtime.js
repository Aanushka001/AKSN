import { API_URL, toWebSocketUrl } from './api';
import { supabase } from './supabase';

// One WebSocket to the API for the whole app (see backend/src/realtime.js).
// It reconnects on its own, and tells the server who is signed in so that
// "booking" messages for this user reach every tab they have open.

const listeners = new Set();
const statusListeners = new Set();
let socket = null;
let status = 'connecting'; // 'connecting' | 'live' | 'offline'
let retryMs = 1000;
let retryTimer = null;
let started = false;

function setStatus(next) {
  status = next;
  statusListeners.forEach((fn) => fn(status));
}

async function sendToken() {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  const { data } = await supabase.auth.getSession();
  socket.send(JSON.stringify({ type: 'auth', token: data.session?.access_token ?? null }));
}

function connect() {
  clearTimeout(retryTimer);
  setStatus('connecting');
  try {
    socket = new WebSocket(toWebSocketUrl(API_URL));
  } catch {
    scheduleRetry();
    return;
  }

  socket.onopen = () => {
    retryMs = 1000;
    setStatus('live');
    sendToken();
  };
  socket.onmessage = (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    listeners.forEach((fn) => fn(message));
  };
  socket.onclose = () => {
    socket = null;
    scheduleRetry();
  };
  socket.onerror = () => socket?.close();
}

// Waits 1s, 2s, 4s ... up to 30s. A sleeping free Render server can take a minute to wake.
function scheduleRetry() {
  setStatus('offline');
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, retryMs);
  retryMs = Math.min(retryMs * 2, 30_000);
}

function start() {
  if (started) return;
  started = true;
  connect();
  // Signing in or out (or a refreshed token) is passed on to the server.
  supabase.auth.onAuthStateChange(() => sendToken());
  // Reconnect at once when the tab or network comes back.
  window.addEventListener('online', () => !socket && connect());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !socket) connect();
  });
}

export function subscribe(listener) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function onStatus(listener) {
  start();
  statusListeners.add(listener);
  listener(status);
  return () => statusListeners.delete(listener);
}
