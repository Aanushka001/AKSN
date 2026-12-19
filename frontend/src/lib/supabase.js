import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || '';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// The values in .env.example are placeholders, so treat them as "not set".
const isPlaceholder = url.includes('your-project-ref') || anonKey === 'your-anon-key';

// Demo mode runs the whole app in the browser with sample data.
// It is on when Supabase isn't configured, or when VITE_DEMO_MODE=true.
export const demoMode = import.meta.env.VITE_DEMO_MODE === 'true' || !url || !anonKey || isPlaceholder;

// Sign-up and sign-in go straight to Supabase Auth from the browser;
// the API only ever receives the resulting access token.
export const supabase = demoMode ? null : createClient(url, anonKey);
