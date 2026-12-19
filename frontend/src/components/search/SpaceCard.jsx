import { estimateCost, formatRupees } from '../../lib/time';
import { availabilityLevel, vehiclesAt } from '../../lib/vehicles';
import { PinIcon, VehicleIcon } from '../icons';

const LEVEL_TEXT = { free: 'Available', low: 'Filling up', full: 'Full' };

export function AvailabilityBadge({ free, capacity }) {
  const level = availabilityLevel(free, capacity);
  return (
    <span className={`badge is-${level}`} title={LEVEL_TEXT[level]}>
      {level === 'full' ? 'Full' : `${free} of ${capacity} free`}
    </span>
  );
}

// One parking place in the results list. Hovering or focusing it highlights its map marker.
export default function SpaceCard({ space, searchWindow, active, flash, bookingKey, onBook, onActivate, onShowOnMap }) {
  return (
    <article
      id={`space-${space.id}`}
      className={['card', 'space', active && 'is-active', flash && 'flash'].filter(Boolean).join(' ')}
      onMouseEnter={() => onActivate(space.id)}
      onFocus={() => onActivate(space.id)}
    >
      <header className="space-head">
        <div>
          <h2>{space.name}</h2>
          <p className="muted small">{space.address ? `${space.address}, ` : ''}{space.city}</p>
        </div>
        {onShowOnMap && space.latitude != null && (
          <button type="button" className="icon-button" onClick={() => onShowOnMap(space.id)} aria-label={`Show ${space.name} on the map`} title="Show on map">
            <PinIcon size={18} />
          </button>
        )}
      </header>
      {vehiclesAt(space).map((vehicle) => {
        const free = space[vehicle.available];
        const key = `${space.id}-${vehicle.type}`;
        return (
          <div key={vehicle.type} className="slot">
            <span className={`vehicle-chip is-${vehicle.type}`} aria-hidden="true">
              <VehicleIcon type={vehicle.type} size={20} />
            </span>
            <div className="slot-info">
              <div>
                <strong>{vehicle.label}</strong>
                <AvailabilityBadge free={free} capacity={space[vehicle.capacity]} />
              </div>
              <div className="muted small">
                {formatRupees(space[vehicle.rate])}/hour
                {searchWindow && ` · ${formatRupees(estimateCost(space[vehicle.rate], searchWindow.start, searchWindow.end))} total`}
              </div>
            </div>
            <button
              type="button"
              className="button small"
              disabled={free === 0 || bookingKey !== ''}
              onClick={() => onBook(space, vehicle)}
            >
              {bookingKey === key ? 'Booking…' : 'Book'}
            </button>
          </div>
        );
      })}
    </article>
  );
}
