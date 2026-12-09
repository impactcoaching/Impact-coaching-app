"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { CLIENT_FEATURE_KEYS, FEATURE_KEYS, cleanFeatureMap, type FeatureKey } from "@/lib/features";

const SQL_FIRST = "Feature switches need a quick database update first: run 0075_feature_switches.sql in Supabase.";
const needsSql = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "42703" || e.code === "PGRST204" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

const key = z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]]);

/** One switch for everyone. Only "off" is stored; on is the default. */
export async function setCoachFeature(k: string, on: boolean): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const parsed = key.safeParse(k);
  if (!parsed.success || typeof on !== "boolean") return { error: "Something went wrong. Please refresh and try again." };
  const { data, error: readErr } = await supabase.from("coach_settings").select("features").eq("id", true).maybeSingle();
  if (needsSql(readErr)) return { error: SQL_FIRST };
  if (readErr) return { error: "Couldn't save. Please try again." };
  const map = cleanFeatureMap(data?.features);
  if (on) delete map[parsed.data];
  else map[parsed.data] = false;
  // One row per coach business (0078), so change ours if it's there, otherwise add it.
  // The database fills in which business it belongs to.
  const row = { features: map, updated_at: new Date().toISOString() };
  const { data: changed, error: updErr } = await supabase.from("coach_settings").update(row).eq("id", true).select("id");
  let error = updErr;
  if (!error && !changed?.length) error = (await supabase.from("coach_settings").insert(row)).error;
  if (needsSql(error)) return { error: SQL_FIRST };
  if (error) return { error: "Couldn't save. Please try again." };
  revalidatePath("/", "layout");
  return {};
}

/** One switch for one client: same as everyone (null), on or off. */
export async function setClientFeature(clientId: string, k: string, value: boolean | null): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(clientId);
  const parsed = key.safeParse(k);
  if (!id.success || !parsed.success || !CLIENT_FEATURE_KEYS.includes(parsed.data) || (value !== null && typeof value !== "boolean"))
    return { error: "Something went wrong. Please refresh and try again." };
  const { data, error: readErr } = await supabase.from("client_settings").select("features").eq("client_id", id.data).maybeSingle();
  if (needsSql(readErr)) return { error: SQL_FIRST };
  if (readErr) return { error: "Couldn't save. Please try again." };
  const map = cleanFeatureMap(data?.features, CLIENT_FEATURE_KEYS);
  if (value === null) delete map[parsed.data];
  else map[parsed.data] = value;
  const { error } = await supabase
    .from("client_settings")
    .upsert({ client_id: id.data, features: map, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
  if (needsSql(error)) return { error: SQL_FIRST };
  if (error) return { error: "Couldn't save. Please try again." };
  revalidatePath("/", "layout");
  return {};
}
