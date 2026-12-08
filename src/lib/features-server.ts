import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ALL_ON, CLIENT_FEATURE_KEYS, cleanFeatureMap, resolveFeatures, type FeatureMap, type Features } from "@/lib/features";

/** Everyone's switches. Before 0075 is run there's no table: everything on. */
export const loadCoachFeatures = cache(async function loadCoachFeatures(supabase: SupabaseClient): Promise<{ map: FeatureMap; ready: boolean }> {
  const { data, error } = await supabase.from("coach_settings").select("features").eq("id", true).maybeSingle();
  if (error) return { map: {}, ready: false };
  return { map: cleanFeatureMap(data?.features), ready: true };
});

/** One client's differences from everyone. */
export const loadClientFeatureMap = cache(async function loadClientFeatureMap(supabase: SupabaseClient, clientId: string): Promise<FeatureMap> {
  const { data, error } = await supabase.from("client_settings").select("features").eq("client_id", clientId).maybeSingle();
  if (error) return {};
  return cleanFeatureMap(data?.features, CLIENT_FEATURE_KEYS);
});

/** What's on for this client (or, with no client, for everyone). */
export async function loadFeatures(supabase: SupabaseClient, clientId?: string | null): Promise<Features> {
  // Both at once: one trip to the database instead of two.
  const [everyone, client] = await Promise.all([loadCoachFeatures(supabase), clientId ? loadClientFeatureMap(supabase, clientId) : Promise.resolve({})]);
  if (!everyone.ready) return { ...ALL_ON };
  return resolveFeatures(everyone.map, client);
}
