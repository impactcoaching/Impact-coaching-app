import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client with the service role key. It skips row level security, so it is only
 * used for the few jobs the database can't do for a signed-in person: making a client's account when
 * Adam adds them, and setting their password from an invite link. Never import this into a client component.
 * Returns null when SUPABASE_SERVICE_ROLE_KEY isn't set.
 */
export function createAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
