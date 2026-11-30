// The server-only Supabase client with the service key. It skips row level security, so it is used only for:
// the coach's Add client invites, the Stripe webhook (no one is signed in) and applying a self-guided review
// (clients can't edit their own targets). Never import this into a client component.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function adminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
