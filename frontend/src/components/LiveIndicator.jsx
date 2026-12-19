import { useRealtimeStatus } from '../hooks/useRealtime';

const STATUS_TEXT = { live: 'Live', connecting: 'Connecting…', offline: 'Reconnecting…' };

// Shows whether the WebSocket for real-time updates is connected.
export default function LiveIndicator() {
  const status = useRealtimeStatus();
  return (
    <span className={`live is-${status}`} title="Real-time updates from the server" role="status">
      <span className="dot" aria-hidden="true" /> {STATUS_TEXT[status]}
    </span>
  );
}
