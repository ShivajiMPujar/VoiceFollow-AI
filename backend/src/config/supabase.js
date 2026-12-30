import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

let supabaseInstance = null;

/**
 * Returns a server-only Supabase client initialized with the new sb_secret_ key.
 * Session persistence and auto-refresh are disabled because this runs strictly on Express.
 * Never expose this client or key to the browser.
 */
export function getSupabaseClient() {
  if (supabaseInstance) {
    return supabaseInstance;
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    const err = new Error(
      'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY in backend/.env.'
    );
    err.statusCode = 503;
    err.code = 'SUPABASE_NOT_CONFIGURED';
    throw err;
  }

  supabaseInstance = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return supabaseInstance;
}
