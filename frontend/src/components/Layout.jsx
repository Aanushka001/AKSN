import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { demoMode } from '../lib/supabase';
import { resetDemo } from '../lib/demo';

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

function DemoBanner() {
  if (!demoMode) return null;
  function handleReset() {
    if (!window.confirm('Clear all demo accounts and bookings saved in this browser?')) return;
    resetDemo();
    window.location.assign('/');
  }
  return (
    <div className="demo-banner" role="note">
      <strong>Demo mode</strong>
      <span>Sample data, saved only in this browser. Add Supabase keys to use the real backend.</span>
      <button type="button" className="link-button" onClick={handleReset}>Reset demo data</button>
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
      <DemoBanner />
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
