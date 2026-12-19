import { useCallback, useEffect, useRef, useState } from 'react';
import { searchSpaces } from '../lib/api';
import { useRealtime } from './useRealtime';

const FLASH_MS = 1500;

// Runs searches and keeps the results on screen live.
//
// search(params) shows a loading state; refresh() quietly re-runs the last
// search. When someone else books or cancels a place on screen for an
// overlapping time (a WebSocket "availability" message), the results refresh
// and that place is briefly marked in flashIds.
export function useSpaceSearch() {
  const [spaces, setSpaces] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchWindow, setSearchWindow] = useState(null); // { start, end } of the results shown
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [flashIds, setFlashIds] = useState(() => new Set());

  const lastParams = useRef(null);
  const pendingFlash = useRef(new Set());
  const refreshTimer = useRef(null);
  const flashTimer = useRef(null);
  const requestId = useRef(0); // ignore answers to searches that were replaced by a newer one

  const search = useCallback(async (params) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const result = await searchSpaces(params);
      if (id !== requestId.current) return;
      lastParams.current = params;
      setSpaces(result.spaces);
      setTotal(result.total);
      setPage(params.page ?? 1);
      setSearchWindow({ start: params.start, end: params.end });
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err.message);
      setSpaces([]);
      setTotal(0);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!lastParams.current) return;
    const id = ++requestId.current;
    const changed = new Set(pendingFlash.current);
    pendingFlash.current.clear();
    try {
      const result = await searchSpaces(lastParams.current);
      if (id !== requestId.current) return;
      setSpaces(result.spaces);
      setTotal(result.total);
      if (changed.size > 0) {
        setFlashIds(changed);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlashIds(new Set()), FLASH_MS);
      }
    } catch {
      // Keep the results on screen; the next update or search will try again.
    }
  }, []);

  useRealtime((message) => {
    if (message.type !== 'availability' || !lastParams.current) return;
    const { start, end } = lastParams.current;
    const overlaps = new Date(message.startsAt) < end && new Date(message.endsAt) > start;
    if (!overlaps || !spaces.some((space) => space.id === message.spaceId)) return;
    pendingFlash.current.add(message.spaceId);
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(refresh, 300); // several changes at once -> one request
  });

  useEffect(
    () => () => {
      clearTimeout(refreshTimer.current);
      clearTimeout(flashTimer.current);
    },
    [],
  );

  return { spaces, total, page, searchWindow, loading, error, flashIds, search, refresh };
}
