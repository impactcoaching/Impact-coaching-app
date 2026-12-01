"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { cleanDays } from "@/lib/training-days";

export type DaysResult = { error?: string; ok?: string; clash?: number; swapped?: boolean };

const NEEDS_SQL = "This needs a quick database update first: run 0056_training_days.sql in Supabase.";
const missing = (e: { code?: string } | null) => e?.code === "PGRST202" || e?.code === "42883" || e?.code === "42703";

/** Client: save the days they usually train. Their sessions move to fit (0056 set_my_train_days). */
export async function setMyTrainDays(days: number[]): Promise<DaysResult> {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "client") return { error: "Only clients can change this here." };
  const d = cleanDays(days);
  if (!d.length) return { error: "Pick at least one day." };
  const { data, error } = await supabase.rpc("set_my_train_days", { days: d });
  if (error) {
    console.error("set_my_train_days", error);
    return { error: missing(error) ? NEEDS_SQL : "Couldn't save your days. Please try again." };
  }
  revalidatePath("/app", "layout");
  const r = (data ?? {}) as { clash?: number | null; swapped?: boolean };
  return { ok: "Saved", clash: Number(r.clash ?? 0), swapped: !!r.swapped };
}

/** Coach: set a client's days, and swap to Full body, Upper, Lower if he taps it. */
export async function coachSetTrainDays(clientId: string, days: number[], swap = false): Promise<DaysResult> {
  const { supabase } = await requireCoach();
  if (!z.string().uuid().safeParse(clientId).success) return { error: "Something went wrong. Please refresh and try again." };
  const d = cleanDays(days);
  if (!d.length) return { error: "Pick at least one day." };
  const { data, error } = await supabase.rpc("coach_set_train_days", { client: clientId, days: d, swap });
  if (error) {
    console.error("coach_set_train_days", error);
    return { error: missing(error) ? NEEDS_SQL : error.message.includes("sign-up") ? "They haven't finished the sign-up questions yet." : "Couldn't save their days. Please try again." };
  }
  revalidatePath(`/coach/clients/${clientId}`, "layout");
  const r = (data ?? {}) as { clash?: number | null; swapped?: boolean };
  return { ok: r.swapped ? "Swapped to Full body, Upper, Lower" : "Saved", clash: Number(r.clash ?? 0), swapped: !!r.swapped };
}

