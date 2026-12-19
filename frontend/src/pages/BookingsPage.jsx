import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cancelBooking, getMyBookings } from '../lib/api';
import { VehicleIcon } from '../components/icons';
import { formatRange, formatRupees } from '../lib/time';
import { vehicleByType } from '../lib/vehicles';
import { useRealtime } from '../hooks/useRealtime';

const STATUS_LABEL = { confirmed: 'Confirmed', cancelled: 'Cancelled' };

function BookingCard({ booking, onCancel, cancelling }) {
  const canCancel = booking.status === 'confirmed' && new Date(booking.ends_at) > new Date();
  return (
    <article className="card booking">
      <span className={`vehicle-chip large is-${booking.vehicle_type}`} aria-hidden="true">
        <VehicleIcon type={booking.vehicle_type} size={24} />
      </span>
      <div className="booking-main">
        <h2>{booking.space?.name ?? 'Parking space'}</h2>
        <p className="muted">{booking.space?.city} · {vehicleByType[booking.vehicle_type]?.label}</p>
        <p>{formatRange(booking.starts_at, booking.ends_at)}</p>
      </div>
      <div className="booking-side">
        <span className={`badge ${booking.status === 'cancelled' ? 'is-full' : 'is-free'}`}>{STATUS_LABEL[booking.status] ?? booking.status}</span>
        <strong>{formatRupees(booking.total_cost)}</strong>
        {canCancel && (
          <button type="button" className="button small secondary" disabled={cancelling} onClick={() => onCancel(booking)}>
            {cancelling ? 'Cancelling…' : 'Cancel'}
          </button>
        )}
      </div>
    </article>
  );
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);

  async function load() {
    try {
      setBookings(await getMyBookings());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // A booking made or cancelled in another tab or device shows up here at once.
  useRealtime((message) => {
    if (message.type === 'booking') load();
  });

  async function handleCancel(booking) {
    if (!window.confirm(`Cancel your booking at ${booking.space?.name ?? 'this space'}?`)) return;
    setCancellingId(booking.id);
    setError('');
    try {
      await cancelBooking(booking.id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingId(null);
    }
  }

  if (error && !bookings) return <div className="alert error">{error}</div>;
  if (!bookings) return <p className="muted center">Loading your bookings…</p>;

  const now = new Date();
  const upcoming = bookings.filter((b) => b.status === 'confirmed' && new Date(b.ends_at) > now).reverse();
  const past = bookings.filter((b) => !upcoming.includes(b));

  return (
    <>
      <h1>My bookings</h1>
      {error && <div className="alert error" role="alert">{error}</div>}
      {bookings.length === 0 && (
        <p className="muted">
          No bookings yet. <Link to="/">Find a parking spot</Link>.
        </p>
      )}
      {upcoming.length > 0 && (
        <section className="stack">
          <h2 className="section-title">Upcoming</h2>
          {upcoming.map((b) => (
            <BookingCard key={b.id} booking={b} onCancel={handleCancel} cancelling={cancellingId === b.id} />
          ))}
        </section>
      )}
      {past.length > 0 && (
        <section className="stack">
          <h2 className="section-title">Past and cancelled</h2>
          {past.map((b) => (
            <BookingCard key={b.id} booking={b} onCancel={handleCancel} cancelling={false} />
          ))}
        </section>
      )}
    </>
  );
}
