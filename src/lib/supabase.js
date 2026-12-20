// Supabase client. The URL and publishable key are meant to ship in the app;
// row level security (supabase/schema.sql) is what protects the data.
// Never put the service_role / secret key here.
import { createClient } from '@supabase/supabase-js';
import { APP_LEVEL } from './appVersion.js';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://qdnrmeipmggpxynggsnl.supabase.co';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_t1fH9gvJjS37LsKKrWqMwQ_0uVdX5ac';

// Database requests say which app level sent them, so supabase/app_version.sql
// can refuse scores from an app too old to score a format right. Only the
// database API gets the header: Edge Functions' CORS lists don't allow it.
const withLevel = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url ?? '';
  if (!url.includes('/rest/v1/')) return fetch(input, init);
  const headers = new Headers(init.headers ?? (typeof input === 'object' ? input.headers : undefined));
  headers.set('x-scribble-level', String(APP_LEVEL));
  return fetch(input, { ...init, headers });
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: withLevel },
  auth: {
    persistSession: true, // stay signed in, including offline on the course
    autoRefreshToken: true,
    detectSessionInUrl: false, // we sign in with a typed code, not a link
  },
});
