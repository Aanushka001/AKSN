import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { PAGE_SIZE, createBooking, getCities, searchSpaces } from '../lib/api';
import { useRealtime } from '../lib/useRealtime';
import { addHours, estimateCost, formatRange, formatRupees, nextStartTime, toLocalInputValue } from '../lib/time';

const DURATIONS = [1, 2, 3, 4, 6, 8, 12, 24];
const VEHICLES = [
  { type: '2w', label: '2-wheeler', capacity: 'capacity_2w', available: 'available_2w', rate: 'rate_2w' },
  { type: '4w', label: '4-wheeler', capacity: 'capacity_4w', available: 'available_4w', rate: 'rate_4w' },
];

function ConfirmDialog({ space, vehicle, searchWindow, onCancel, onConfirm }) {
  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const rate = space[vehicle.rate];
  const total = estimateCost(rate, searchWindow.start, searchWindow.end);
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="card dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title">Confirm booking</h2>
        <dl className="summary">
          <dt>Place</dt>
          <dd>{space.name}, {space.city}</dd>
          <dt>Vehicle</dt>
          <dd>{vehicle.label}</dd>
          <dt>When</dt>
          <dd>{formatRange(searchWindow.start, searchWindow.end)}</dd>
          <dt>Price</dt>
          <dd>
            <strong>{formatRupees(total)}</strong> <span className="muted small">({formatRupees(rate)}/hour, charged per started hour)</span>
          </dd>
        </dl>
        <div className="dialog-actions">
          <button type="button" className="button ghost" onClick={onCancel}>Back</button>
          <button type="button" className="button" onClick={onConfirm} autoFocus>Book for {formatRupees(total)}</button>
        </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [cities, setCities] = useState([]);
  const [city, setCity] = useState('');
  const [query, setQuery] = useState('');
  const [startValue, setStartValue] = useState(() => toLocalInputValue(nextStartTime()));
  const [duration, setDuration] = useState(2);

  const [spaces, setSpaces] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchWindow, setWindow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [bookingKey, setBookingKey] = useState('');
  const [pending, setPending] = useState(null); // { space, vehicle } awaiting confirmation
  const [flashIds, setFlashIds] = useState(() => new Set()); // spaces just changed by someone else

  // What the results on screen were searched with, so live updates re-check
  // exactly those results even if the form has been edited since.
  const lastSearch = useRef(null);
  const refreshTimer = useRef(null);
  const changedIds = useRef(new Set());

  useEffect(() => {
    getCities().then(setCities).catch(() => setCities([]));
  }, []);

  const runSearch = useCallback(async (targetPage = 1) => {
    const start = new Date(startValue);
    if (Number.isNaN(start.getTime())) {
      setError('Pick a valid start time.');
      return;
    }
    const end = addHours(start, duration);
    setLoading(true);
    setError('');
    try {
      const params = { city, query: query.trim(), start, end, page: targetPage };
      const result = await searchSpaces(params);
      lastSearch.current = params;
      setSpaces(result.spaces);
      setTotal(result.total);
      setPage(targetPage);
      setWindow({ start, end });
    } catch (err) {
      setError(err.message);
      setSpaces([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [city, query, startValue, duration]);

  useEffect(() => {
    runSearch();
    // Search once on load; later searches run when the form is submitted.
  }, []);

  // Re-fetch the results on screen without the loading state, then highlight what changed.
  const refreshResults = useCallback(async () => {
    if (!lastSearch.current) return;
    const ids = new Set(changedIds.current);
    changedIds.current.clear();
    try {
      const result = await searchSpaces(lastSearch.current);
      setSpaces(result.spaces);
      setTotal(result.total);
      setFlashIds(ids);
      setTimeout(() => setFlashIds(new Set()), 1500);
    } catch {
      // Keep showing the last results; the next update or search will try again.
    }
  }, []);

  // A booking was made or cancelled somewhere. If it is for a place on screen and
  // overlaps the time searched, its free-spot count may have changed.
  useRealtime((message) => {
    if (message.type !== 'availability' || !lastSearch.current) return;
    const { start, end } = lastSearch.current;
    const overlaps = new Date(message.startsAt) < end && new Date(message.endsAt) > start;
    if (!overlaps || !spaces.some((space) => space.id === message.spaceId)) return;
    changedIds.current.add(message.spaceId);
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(refreshResults, 300); // several changes at once -> one request
  });

  useEffect(() => () => clearTimeout(refreshTimer.current), []);

  function goToPage(target) {
    runSearch(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBook(space, vehicle) {
    if (!user) {
      navigate('/login', { state: { from: '/' } });
      return;
    }
    setMessage(null);
    setPending({ space, vehicle });
  }

  async function confirmBooking() {
    const { space, vehicle } = pending;
    setPending(null);
    const key = `${space.id}-${vehicle.type}`;
    setBookingKey(key);
    setMessage(null);
    try {
      await createBooking({
        spaceId: space.id,
        vehicleType: vehicle.type,
        startsAt: searchWindow.start.toISOString(),
        endsAt: searchWindow.end.toISOString(),
      });
      setMessage({ kind: 'success', text: `Booked a ${vehicle.label} spot at ${space.name}.` });
    } catch (err) {
      setMessage({ kind: 'error', text: err.message });
    } finally {
      setBookingKey('');
      refreshResults();
    }
  }

  return (
    <>
      <section className="hero">
        <h1>Book parking by the hour</h1>
        <p className="muted">See live availability for 2-wheelers and 4-wheelers, and reserve a spot before you leave.</p>

        <form
          className="search card"
          onSubmit={(event) => {
            event.preventDefault();
            setMessage(null);
            runSearch();
          }}
        >
          <label>
            City
            <select value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">All {cities.length || ''} cities</option>
              {cities.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city} ({c.spaces.toLocaleString('en-IN')})
                </option>
              ))}
            </select>
          </label>
          <label>
            Area or name
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. metro, MG Road"
              maxLength={60}
            />
          </label>
          <label>
            From
            <input
              type="datetime-local"
              value={startValue}
              min={toLocalInputValue(new Date())}
              onChange={(e) => setStartValue(e.target.value)}
              required
            />
          </label>
          <label>
            For
            <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {DURATIONS.map((h) => (
                <option key={h} value={h}>{h} {h === 1 ? 'hour' : 'hours'}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="button" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>
      </section>

      {message && (
        <div className={`alert ${message.kind}`} role="status">
          {message.text}{' '}
          {message.kind === 'success' && <Link to="/bookings">View my bookings</Link>}
        </div>
      )}
      {error && <div className="alert error" role="alert">{error}</div>}

      {searchWindow && !error && (
        <p className="muted results-heading">
          {total === 0
            ? 'No places'
            : `${((page - 1) * PAGE_SIZE + 1).toLocaleString('en-IN')}–${((page - 1) * PAGE_SIZE + spaces.length).toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} ${total === 1 ? 'place' : 'places'}`}{' '}
          · {formatRange(searchWindow.start, searchWindow.end)}
        </p>
      )}

      <div className="grid">
        {spaces.map((space) => (
          <article key={space.id} className={`card space ${flashIds.has(space.id) ? 'flash' : ''}`}>
            <header>
              <h2>{space.name}</h2>
              <p className="muted">{space.address ? `${space.address}, ` : ''}{space.city}</p>
            </header>
            {VEHICLES.filter((v) => space[v.capacity] > 0).map((vehicle) => {
              const free = space[vehicle.available];
              const key = `${space.id}-${vehicle.type}`;
              return (
                <div key={vehicle.type} className="slot">
                  <div>
                    <strong>{vehicle.label}</strong>
                    <span className={`badge ${free === 0 ? 'full' : ''}`}>
                      {free === 0 ? 'Full' : `${free} of ${space[vehicle.capacity]} free`}
                    </span>
                    <div className="muted small">
                      {formatRupees(space[vehicle.rate])}/hour · {formatRupees(estimateCost(space[vehicle.rate], searchWindow.start, searchWindow.end))} total
                    </div>
                  </div>
                  <button
                    type="button"
                    className="button small"
                    disabled={free === 0 || bookingKey !== ''}
                    onClick={() => handleBook(space, vehicle)}
                  >
                    {bookingKey === key ? 'Booking…' : 'Book'}
                  </button>
                </div>
              );
            })}
          </article>
        ))}
      </div>

      {!loading && !error && spaces.length === 0 && <p className="muted center">No parking found for this search.</p>}

      {total > PAGE_SIZE && (
        <nav className="pager" aria-label="Results pages">
          <button type="button" className="button ghost small" disabled={loading || page === 1} onClick={() => goToPage(page - 1)}>
            ← Previous
          </button>
          <span className="muted">
            Page {page} of {Math.ceil(total / PAGE_SIZE).toLocaleString('en-IN')}
          </span>
          <button
            type="button"
            className="button ghost small"
            disabled={loading || page * PAGE_SIZE >= total}
            onClick={() => goToPage(page + 1)}
          >
            Next →
          </button>
        </nav>
      )}

      {pending && (
        <ConfirmDialog
          space={pending.space}
          vehicle={pending.vehicle}
          searchWindow={searchWindow}
          onCancel={() => setPending(null)}
          onConfirm={confirmBooking}
        />
      )}
    </>
  );
}
