import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider';
import Layout from './components/Layout';
import RequireAuth from './components/RequireAuth';
import BookingsPage from './pages/BookingsPage';
import LoginPage from './pages/LoginPage';
import ProfilePage from './pages/ProfilePage';
import SearchPage from './pages/SearchPage';
import { supabaseConfigured } from './lib/supabase';

function SetupNotice() {
  return (
    <main className="container page narrow">
      <h1>Almost there</h1>
      <p>
        Copy <code>frontend/.env.example</code> to <code>frontend/.env</code>, add your Supabase URL and anon key, then
        restart <code>npm run dev</code>.
      </p>
    </main>
  );
}

function NotFound() {
  return (
    <div className="center">
      <h1>Page not found</h1>
      <Link to="/">Back to search</Link>
    </div>
  );
}

export default function App() {
  if (!supabaseConfigured) return <SetupNotice />;

  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<SearchPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="bookings" element={<RequireAuth><BookingsPage /></RequireAuth>} />
            <Route path="profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
