import { useEffect, useRef, useState } from 'react';
import { onStatus, subscribe } from '../lib/realtime';

// Calls handler(message) for every real-time message while the component is shown.
export function useRealtime(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((message) => ref.current(message)), []);
}

// 'connecting' | 'live' | 'offline'
export function useRealtimeStatus() {
  const [status, setStatus] = useState('connecting');
  useEffect(() => onStatus(setStatus), []);
  return status;
}
