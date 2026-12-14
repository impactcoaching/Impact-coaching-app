"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { isDate } from "@/lib/nutrition";
import { HOME_CARDS } from "@/lib/home";

type Result = { error?: string };
/** Row level security said no: a finished trial, or a self-guided client whose free days haven't started or whose subscription has stopped. */
const LOCKED = "Your plan isn't active yet, so this can't be saved. Start your free days (or sort your subscription) under Account.";
const msg = (e: { code?: string }, fallback: string) => (e.code === "42501" ? LOCKED : fallback);
const date = z.string().refine((d) => isDate(d), "Bad date");

/** Save today's (or another day's) weight, in kg. */
export async function logWeight(input: { date: string; weight_kg: number }): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = z.object({ date, weight_kg: z.number().min(25).max(350) }).safeParse(input);
  if (!p.success) return { error: "That weight doesn't look right. Check the number." };
  const { error } = await supabase
    .from("weight_logs")
    .upsert({ client_id: user.id, log_date: p.data.date, weight_kg: Math.round(p.data.weight_kg * 10) / 10, updated_at: new Date().toISOString() }, { onConflict: "client_id,log_date" });
  if (error) return { error: msg(error, "Couldn't save your weight. Please try again.") };
  revalidatePath("/app");
  revalidatePath("/app/checkin");
  revalidatePath("/app/history");
  return {};
}

/** Tick a habit (1 or 0) or set its count for the day. */
export async function logHabit(input: { date: string; habit_id: string; value: number }): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = z.object({ date, habit_id: z.string().min(1).max(40), value: z.number().min(0).max(99999) }).safeParse(input);
  if (!p.success) return { error: "Couldn't save that." };
  const { error } = await supabase
    .from("habit_logs")
    .upsert({ client_id: user.id, log_date: p.data.date, habit_id: p.data.habit_id, value: p.data.value, updated_at: new Date().toISOString() }, { onConflict: "client_id,log_date,habit_id" });
  if (error) return { error: msg(error, "Couldn't save that. Please try again.") };
  revalidatePath("/app");
  revalidatePath("/app/history");
  return {};
}

/** Set the day's water total (ml). Same row the Food page uses. */
export async function setWater(input: { date: string; water_ml: number }): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = z.object({ date, water_ml: z.number().int().min(0).max(20000) }).safeParse(input);
  if (!p.success) return { error: "Couldn't save that." };
  const { error } = await supabase.from("nutrition_days").upsert({ client_id: user.id, log_date: p.data.date, water_ml: p.data.water_ml }, { onConflict: "client_id,log_date" });
  if (error) return { error: "Couldn't save your water. Please try again." };
  revalidatePath("/app");
  revalidatePath("/app/food");
  revalidatePath("/app/history");
  return {};
}

/** Set a day's step count (today from Home, past days from History). Same row the Train page uses. */
export async function setSteps(input: { date: string; steps: number }): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = z.object({ date, steps: z.number().int().min(0).max(150000) }).safeParse(input);
  if (!p.success) return { error: "Steps should be a whole number." };
  const { error } = await supabase.from("step_logs").upsert({ client_id: user.id, log_date: p.data.date, steps: p.data.steps });
  if (error) return { error: msg(error, "Couldn't save your steps. Please try again.") };
  revalidatePath("/app");
  revalidatePath("/app/train");
  revalidatePath("/app/history");
  return {};
}

const cardIds = HOME_CARDS.map((c) => c.id) as [string, ...string[]];

/** The client's own choice of Home cards, and kg or stones. */
export async function saveHomePrefs(input: { cards?: Record<string, boolean>; weight_unit?: "kg" | "st" }): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = z.object({ cards: z.record(z.enum(cardIds), z.boolean()).optional(), weight_unit: z.enum(["kg", "st"]).optional() }).safeParse(input);
  if (!p.success) return { error: "Couldn't save that." };
  const { error } = await supabase
    .from("home_prefs")
    .upsert({ client_id: user.id, ...p.data, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
  if (error) return { error: "Couldn't save that. Please try again." };
  revalidatePath("/app");
  return {};
}
