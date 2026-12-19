import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { CarIcon } from './icons';
import LiveIndicator from './LiveIndicator';
import SlowServerNotice from './SlowServerNotice';
import ThemeToggle from './ThemeToggle';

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
            <span className="brand-mark"><CarIcon size={18} /></span> AKSN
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
          <div className="topbar-tools">
            <LiveIndicator />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <SlowServerNotice />
      <main className="container page">
        <Outlet />
      </main>
      <footer className="container footer muted">
        AKSN · React, Node.js and Supabase · Map data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors ·{' '}
        <a href="https://github.com/Aanushka001/AKSN" target="_blank" rel="noreferrer">Source on GitHub</a>
      </footer>
    </>
  );
}
