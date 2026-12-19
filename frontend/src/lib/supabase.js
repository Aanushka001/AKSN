import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || '';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// The values in .env.example are placeholders, so treat them as "not set".
export const supabaseConfigured = Boolean(url && anonKey) && !url.includes('your-project-ref') && anonKey !== 'your-anon-key';

// Sign-up and sign-in go straight to Supabase Auth from the browser;
// the API only ever receives the resulting access token.
export const supabase = supabaseConfigured ? createClient(url, anonKey) : null;
