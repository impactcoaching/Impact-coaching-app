"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { MAX_HABITS, habitLine, habitSchema, type Habit } from "@/lib/home";

/**
 * Save a client's habits (sent as JSON from the editor), their daily water target and how often
 * they weigh in. The plain one-line list is kept up to date too, for the plan PDF.
 */
export async function saveHabits(form: FormData) {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("client_id"));
  if (!id.success) redirect("/coach/clients");
  let raw: unknown = [];
  try {
    raw = JSON.parse(String(form.get("habit_list") ?? "[]"));
  } catch {
    raw = [];
  }
  const parsed = z.array(habitSchema).max(MAX_HABITS).safeParse(raw);
  const back = `/coach/clients/${id.data}/habits`;
  if (!parsed.success) redirect(`${back}?error=habits`);
  // A counted habit needs its number. Without one it becomes a tick-off habit.
  const list: Habit[] = parsed.data.map((h) => (h.kind !== "tick" && !h.target ? { ...h, kind: "tick" as const, target: undefined, unit: undefined } : h));

  const litres = String(form.get("water_l") ?? "").replace(",", ".").trim();
  const water = litres ? Math.round(Number(litres) * 1000) : null;
  if (water != null && (!Number.isFinite(water) || water < 250 || water > 10000)) redirect(`${back}?error=water`);
  const weigh = z.enum(["daily", "checkin", "off"]).catch("daily").parse(form.get("weigh_ins"));

  const { error } = await supabase.from("client_settings").upsert(
    { client_id: id.data, habit_list: list, habits: list.map(habitLine), water_target_ml: water, weigh_ins: weigh, updated_at: new Date().toISOString() },
    { onConflict: "client_id" },
  );
  revalidatePath("/app");
  redirect(`${back}?${error ? "error=save" : "saved=1"}`);
}
