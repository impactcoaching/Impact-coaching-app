"use server";

// A new coach's set-up checklist (0082): tick a step, or hide the list.
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { MANUAL_KEYS, type ManualKey } from "@/lib/onboarding";

async function updateSetup(change: (s: Record<string, unknown>) => Record<string, unknown>) {
  const { supabase, profile } = await requireCoach();
  if (!profile.coach_id) return { error: "No business found." };
  const { data, error: readErr } = await supabase.from("coaches").select("setup").eq("id", profile.coach_id).maybeSingle<{ setup: Record<string, unknown> | null }>();
  if (readErr || !data) return { error: "Run 0082_coach_onboarding.sql in Supabase first." };
  const { error } = await supabase.from("coaches").update({ setup: change({ ...(data.setup ?? {}) }) }).eq("id", profile.coach_id);
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/coach");
  return { ok: true };
}

export async function tickSetup(key: ManualKey, on = true) {
  if (!MANUAL_KEYS.includes(key)) return { error: "Unknown step." };
  return updateSetup((s) => {
    if (on) s[key] = new Date().toISOString();
    else delete s[key];
    return s;
  });
}

export async function hideSetup() {
  return updateSetup((s) => ({ ...s, hidden: new Date().toISOString() }));
}
