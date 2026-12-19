import { useEffect } from 'react';
import { estimateCost, formatRange, formatRupees } from '../../lib/time';
import { VehicleIcon } from '../icons';

export default function ConfirmDialog({ space, vehicle, searchWindow, onCancel, onConfirm }) {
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
          <dd className="with-icon"><VehicleIcon type={vehicle.type} size={18} /> {vehicle.label}</dd>
          <dt>When</dt>
          <dd>{formatRange(searchWindow.start, searchWindow.end)}</dd>
          <dt>Price</dt>
          <dd>
            <strong>{formatRupees(total)}</strong>{' '}
            <span className="muted small">({formatRupees(rate)}/hour, charged per started hour)</span>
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
