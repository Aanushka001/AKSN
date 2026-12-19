import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { useRealtimeStatus } from '../lib/useRealtime';

const STATUS_TEXT = { live: 'Live', connecting: 'Connecting…', offline: 'Reconnecting…' };

function LiveIndicator() {
  const status = useRealtimeStatus();
  return (
    <span className={`live ${status}`} title="Real-time updates from the server" role="status">
      <span className="dot" aria-hidden="true" /> {STATUS_TEXT[status]}
    </span>
  );
}

function SlowServerNotice() {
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

export default function Layout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate('/');
  }

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">A</span> AKSN
          </Link>
          <nav className="nav">
            <LiveIndicator />
            <NavLink to="/" end>Find parking</NavLink>
            {user && <NavLink to="/bookings">My bookings</NavLink>}
            {user && <NavLink to="/profile">Profile</NavLink>}
            {user ? (
              <button type="button" className="link-button" onClick={handleSignOut}>Sign out</button>
            ) : (
              <NavLink to="/login">Sign in</NavLink>
            )}
          </nav>
        </div>
      </header>
      <SlowServerNotice />
      <main className="container page">
        <Outlet />
      </main>
      <footer className="container footer muted">
        AKSN · React, Node.js and Supabase ·{' '}
        <a href="https://github.com/Aanushka001/AKSN" target="_blank" rel="noreferrer">Source on GitHub</a>
      </footer>
    </>
  );
}
