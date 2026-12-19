import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { createBooking, getCities, searchSpaces } from '../lib/api';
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
  const [startValue, setStartValue] = useState(() => toLocalInputValue(nextStartTime()));
  const [duration, setDuration] = useState(2);

  const [spaces, setSpaces] = useState([]);
  const [searchWindow, setWindow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [bookingKey, setBookingKey] = useState('');
  const [pending, setPending] = useState(null); // { space, vehicle } awaiting confirmation

  useEffect(() => {
    getCities().then(setCities).catch(() => setCities([]));
  }, []);

  const runSearch = useCallback(async () => {
    const start = new Date(startValue);
    if (Number.isNaN(start.getTime())) {
      setError('Pick a valid start time.');
      return;
    }
    const end = addHours(start, duration);
    setLoading(true);
    setError('');
    try {
      const result = await searchSpaces({ city, start, end });
      setSpaces(result.spaces);
      setWindow({ start, end });
    } catch (err) {
      setError(err.message);
      setSpaces([]);
    } finally {
      setLoading(false);
    }
  }, [city, startValue, duration]);

  useEffect(() => {
    runSearch();
    // Search once on load; later searches run when the form is submitted.
  }, []);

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
      runSearch();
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
              <option value="">All cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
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
          {spaces.length} {spaces.length === 1 ? 'place' : 'places'} · {formatRange(searchWindow.start, searchWindow.end)}
        </p>
      )}

      <div className="grid">
        {spaces.map((space) => (
          <article key={space.id} className="card space">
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
