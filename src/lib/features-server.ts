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

/** What the platform admin has set for this business (0081): switches above the coach's own, AI, client cap. */
export type BusinessLimits = { off: FeatureMap; ai: boolean; cap: number | null };
export const loadBusinessLimits = cache(async function loadBusinessLimits(supabase: SupabaseClient): Promise<BusinessLimits> {
  const { data, error } = await supabase.rpc("my_business_limits");
  const row = !error && Array.isArray(data) ? (data[0] as { admin_features: unknown; ai_enabled: boolean; client_cap: number } | undefined) : undefined;
  if (!row) return { off: {}, ai: true, cap: null };
  return { off: cleanFeatureMap(row.admin_features), ai: row.ai_enabled !== false, cap: row.client_cap ?? null };
});

/** What's on for this client (or, with no client, for everyone). The admin's "off" beats everything. */
export async function loadFeatures(supabase: SupabaseClient, clientId?: string | null): Promise<Features> {
  // All at once: one trip to the database instead of three.
  const [everyone, client, limits] = await Promise.all([
    loadCoachFeatures(supabase),
    clientId ? loadClientFeatureMap(supabase, clientId) : Promise.resolve({}),
    loadBusinessLimits(supabase),
  ]);
  const f = everyone.ready ? resolveFeatures(everyone.map, client) : { ...ALL_ON };
  for (const [k, v] of Object.entries(limits.off)) if (v === false && k in f) f[k as keyof Features] = false;
  return f;
}
