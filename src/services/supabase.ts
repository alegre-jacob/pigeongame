import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Supabase client, or `null` when env vars are missing (offline mode: rank against priors only). */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'dp:auth' } })
    : null;

export const isOnlineMode = () => supabase !== null;

let sessionPromise: Promise<boolean> | null = null;

/**
 * Make sure we have an (anonymous) auth session, reusing an existing one.
 * Resolves false in offline mode. Concurrent callers share one sign-in.
 */
export function ensureSession(client: SupabaseClient | null = supabase): Promise<boolean> {
  if (!client) return Promise.resolve(false);
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const { data } = await client.auth.getSession();
      if (data.session) return true;
      const { error } = await client.auth.signInAnonymously();
      if (error) throw error;
      return true;
    })().catch((e) => {
      sessionPromise = null;
      throw e;
    });
  }
  return sessionPromise;
}
