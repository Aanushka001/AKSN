import { useEffect, useState } from 'react';

// Free hosting sleeps when idle; lib/api.js fires 'api-slow' when a request takes a while.
export default function SlowServerNotice() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const onSlow = (event) => setSlow(event.detail);
    window.addEventListener('api-slow', onSlow);
    return () => window.removeEventListener('api-slow', onSlow);
  }, []);
  if (!slow) return null;
  return (
    <div className="notice" role="status">
      Waking up the server. The free hosting plan sleeps when idle, so the first request can take up to a minute.
    </div>
  );
}
