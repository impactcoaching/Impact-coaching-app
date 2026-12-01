// Who gets "My own days" (0040 for self-guided, 0053 for coaching clients). Adam's plan stays the main thing; own days
// are built to his targets. Adam can switch them off per coaching client (client_settings.own_days, on by default).
import type { SupabaseClient } from "@supabase/supabase-js";

export async function ownDaysOn(supabase: SupabaseClient, profile: { id: string; status: string }) {
  if (profile.status === "self_guided") return true;
  if (profile.status !== "active" && profile.status !== "paused") return false;
  const { data, error } = await supabase.from("client_settings").select("own_days").eq("client_id", profile.id).maybeSingle();
  // Before 0053 the column is missing, so coaching clients don't get them yet.
  if (error) return false;
  return (data as { own_days?: boolean } | null)?.own_days ?? true;
}
