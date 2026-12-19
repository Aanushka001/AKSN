import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && anonKey);

// Sign-up and sign-in go straight to Supabase Auth from the browser;
// the API only ever receives the resulting access token.
export const supabase = supabaseConfigured ? createClient(url, anonKey) : null;
