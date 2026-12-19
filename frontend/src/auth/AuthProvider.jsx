import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { demoMode, supabase } from '../lib/supabase';
import { demoAuth } from '../lib/demo';

const auth = demoMode ? demoAuth : supabase.auth;

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = auth.onAuthStateChange((_event, newSession) => setSession(newSession));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signIn: (email, password) => auth.signInWithPassword({ email, password }),
      signUp: (email, password, fullName) =>
        auth.signUp({ email, password, options: { data: { full_name: fullName } } }),
      signOut: () => auth.signOut(),
    }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
