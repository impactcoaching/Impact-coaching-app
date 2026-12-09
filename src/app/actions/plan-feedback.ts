"use server";

// Self-guided check-ins: "Anything you'd like to change?" (Adam, 1 Dec 2026). Each choice changes the plan straight
// away by a fixed rule in SQL (0045_plan_feedback.sql), and the latest change can be undone. No AI, nothing waits on Adam.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { GYM_PRESETS, INJURY_AREAS } from "@/lib/options";
import { currentKcal, keepCalories } from "@/lib/self-guided-server";
import { getBrand } from "@/lib/brand-server";

export type ChangeResult = { done?: string; error?: string };
type RpcError = { code?: string; message: string } | null;

function errText(error: RpcError): string {
  if (!error) return "Something went wrong. Please try again.";
  if (error.code === "42501") return "Your subscription isn't active, so your plan can't be changed. Sort it in Account.";
  if (error.code === "PGRST202" || error.code === "42883") return "This isn't switched on yet. Please try again later.";
  // Our own messages (P0001 raise, P0002 "can't do that") are written for clients.
  if (error.code === "P0001" || error.code === "P0002") return error.message;
  console.error("[plan-feedback]", error);
  return "Something went wrong. Please try again.";
}

async function run(fn: string, args: Record<string, unknown> = {}): Promise<ChangeResult> {
  const { supabase, profile } = await requireProfile();
  if (profile.status !== "self_guided") return { error: "Only self-guided plans change here." };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { error: errText(error) };
  revalidatePath("/app", "layout");
  return { done: String(data ?? "Done.") };
}

const id = z.string().uuid();

/** Up to 3 swaps for an exercise in their programme. */
export async function exerciseSwaps(weId: string): Promise<{ options?: { id: string; name: string }[]; error?: string }> {
  const { supabase } = await requireProfile();
  if (!id.safeParse(weId).success) return { error: "Pick an exercise." };
  const { data, error } = await supabase.rpc("sg_swap_options", { we_id: weId });
  if (error) return { error: errText(error) };
  const options = (data ?? []) as { id: string; name: string }[];
  return options.length ? { options } : { error: "No other exercises for that muscle fit your kit. Try another one." };
}

export async function swapExercise(weId: string, toId: string) {
  if (!id.safeParse(weId).success || !id.safeParse(toId).success) return { error: "Pick a swap." };
  return run("sg_swap_exercise", { we_id: weId, to_ex: toId });
}

export async function addSoreArea(area: string) {
  if (!INJURY_AREAS.some((a) => a.value === area)) return { error: "Pick an area." };
  return run("sg_add_sore_area", { area });
}

export async function shorterSessions() {
  return run("sg_shorter_sessions");
}

export async function changeProgramme(days: number, place: "gym" | "home" | null) {
  if (!Number.isInteger(days) || days < 3 || days > 6) return { error: "Pick 3 to 6 days." };
  const kit = place === "home" ? GYM_PRESETS.home.kit : place === "gym" ? GYM_PRESETS.big.kit : null;
  const r = await run("sg_change_programme", { days, place, kit_now: kit });
  // The new sessions go on the days they usually train (0056; harmless before it).
  if (!r.error) await (await requireProfile()).supabase.rpc("fit_my_week");
  return r;
}

/** factor = new grams / old grams, worked out on the page with swapGrams (keeps the main macro the same). */
export async function swapFood(fromId: string, toId: string, factor: number) {
  if (!id.safeParse(fromId).success || !id.safeParse(toId).success || !(factor > 0.1 && factor < 10)) return { error: "Pick a swap." };
  return run("sg_swap_food", { from_food: fromId, to_food: toId, factor });
}

export async function tooHungry() {
  return run("sg_too_hungry");
}

export async function mealCount(more: boolean) {
  return run("sg_meal_count", { more });
}

export async function changeDiet(eats: string) {
  if (!["everything", "pescatarian", "vegetarian", "vegan"].includes(eats)) return { error: "Pick how you eat." };
  const { user, profile } = await requireProfile();
  if (profile.status !== "self_guided") return { error: "Only self-guided plans change here." };
  // The new plan starts at their template calories: bring it back to where their reviews had got them.
  const kcal = await currentKcal(user.id);
  const r = await run("sg_change_diet", { eats_now: eats });
  if (r.done) {
    // Their allergies and the foods they said they don't eat (0046), then back to their calories.
    const { supabase } = await requireProfile();
    await supabase.rpc("trim_my_programme");
    await keepCalories(user.id, kcal);
  }
  return r;
}

export async function sendPlanNote(area: "training" | "nutrition", body: string) {
  const { COACH_NAME, HE } = await getBrand();
  const text = body.trim().slice(0, 1000);
  if (!text) return { error: "Write a note first." };
  const r = await run("sg_note", { area, body: text });
  return r.done ? { done: `Thanks. ${COACH_NAME} reads these when ${HE} reviews the plans, and they help shape them. No reply is needed.` } : r;
}

export async function undoChange(changeId: string) {
  if (!id.safeParse(changeId).success) return { error: "Nothing to undo." };
  return run("sg_undo_change", { change: changeId });
}
