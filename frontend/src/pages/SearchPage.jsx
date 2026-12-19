import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { BikeIcon, CarIcon } from '../components/icons';
import ConfirmDialog from '../components/search/ConfirmDialog';
import Pager from '../components/search/Pager';
import SearchForm from '../components/search/SearchForm';
import SpaceCard from '../components/search/SpaceCard';
import SpaceMap from '../components/search/SpaceMap';
import ViewSwitch from '../components/search/ViewSwitch';
import { useSpaceSearch } from '../hooks/useSpaceSearch';
import { PAGE_SIZE, createBooking, getCities } from '../lib/api';
import { addHours, formatRange, nextStartTime, toLocalInputValue } from '../lib/time';

const VIEW_KEY = 'aksn-view';
const initialView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) || 'split';
  } catch {
    return 'split';
  }
};

export default function SearchPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const results = useSpaceSearch();
  const { spaces, total, page, searchWindow, loading, error, flashIds } = results;

  const [cities, setCities] = useState([]);
  const [form, setForm] = useState(() => ({
    city: '',
    query: '',
    startValue: toLocalInputValue(nextStartTime()),
    duration: 2,
  }));
  const [view, setView] = useState(initialView);
  const [activeId, setActiveId] = useState(null); // place highlighted in both list and map
  const [focus, setFocus] = useState(null); // { id, token }: place to fly to on the map
  const [message, setMessage] = useState(null);
  const [formError, setFormError] = useState('');
  const [bookingKey, setBookingKey] = useState('');
  const [pending, setPending] = useState(null); // { space, vehicle } awaiting confirmation

  useEffect(() => {
    getCities().then(setCities).catch(() => setCities([]));
  }, []);

  const runSearch = useCallback(
    (targetPage = 1) => {
      const start = new Date(form.startValue);
      if (Number.isNaN(start.getTime())) {
        setFormError('Pick a valid start time.');
        return;
      }
      setFormError('');
      results.search({ city: form.city, query: form.query.trim(), start, end: addHours(start, form.duration), page: targetPage });
    },
    [form, results.search],
  );

  useEffect(() => {
    runSearch();
    // Search once on load; later searches run when the form is submitted.
  }, []);

  function changeView(next) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Not saved in private mode; that's fine.
    }
  }

  function activate(id, { scroll = false } = {}) {
    setActiveId(id);
    if (!scroll) return;
    const card = document.getElementById(`space-${id}`);
    const list = card?.closest('.results-list');
    if (!card || !list) return;
    if (list.scrollHeight > list.clientHeight) {
      // Split view: scroll only the list beside the map, not the whole page.
      list.scrollTo({ top: card.offsetTop - 8, behavior: 'smooth' });
    } else {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function showOnMap(id) {
    setActiveId(id);
    setFocus({ id, token: Date.now() });
    if (view === 'list') changeView('split');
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
    setBookingKey(`${space.id}-${vehicle.type}`);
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
      results.refresh();
    }
  }

  const shownError = formError || error;
  const from = (page - 1) * PAGE_SIZE + 1;

  return (
    <>
      <section className="hero">
        <h1>Book parking by the hour</h1>
        <p className="muted hero-sub">
          <span className="with-icon"><CarIcon size={18} /> Cars</span>
          <span className="with-icon"><BikeIcon size={18} /> Bikes</span>
          <span>Live availability across {cities.length || 100} cities</span>
        </p>
        <SearchForm
          values={form}
          onChange={(field, value) => setForm((f) => ({ ...f, [field]: value }))}
          onSubmit={() => {
            setMessage(null);
            runSearch();
          }}
          cities={cities}
          loading={loading}
        />
      </section>

      {message && (
        <div className={`alert ${message.kind}`} role="status">
          {message.text} {message.kind === 'success' && <Link to="/bookings">View my bookings</Link>}
        </div>
      )}
      {shownError && <div className="alert error" role="alert">{shownError}</div>}

      <div className="results-bar">
        <p className="muted">
          {searchWindow && !shownError && (
            <>
              {total === 0
                ? 'No places'
                : `${from.toLocaleString('en-IN')}–${(from + spaces.length - 1).toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} ${total === 1 ? 'place' : 'places'}`}{' '}
              · {formatRange(searchWindow.start, searchWindow.end)}
            </>
          )}
        </p>
        <ViewSwitch view={view} onChange={changeView} />
      </div>

      <div className={`results view-${view}`}>
        {view !== 'map' && (
          <div className="results-list">
            {spaces.map((space) => (
              <SpaceCard
                key={space.id}
                space={space}
                searchWindow={searchWindow}
                active={space.id === activeId}
                flash={flashIds.has(space.id)}
                bookingKey={bookingKey}
                onBook={handleBook}
                onActivate={activate}
                onShowOnMap={showOnMap}
              />
            ))}
            {!loading && !shownError && spaces.length === 0 && <p className="muted center">No parking found for this search.</p>}
            {loading && spaces.length === 0 && <p className="muted center">Searching…</p>}
          </div>
        )}
        {view !== 'list' && (
          <div className="results-map">
            <SpaceMap spaces={spaces} activeId={activeId} focus={focus} view={view} onActivate={activate} onBook={handleBook} />
          </div>
        )}
      </div>

      <Pager
        page={page}
        total={total}
        loading={loading}
        onPage={(target) => {
          runSearch(target);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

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
