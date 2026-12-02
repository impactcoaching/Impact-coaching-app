"use server";

// Clients' own workouts (every plan, 0050_client_extras.sql) and own meal days (0040 self-guided, 0053 coaching clients).
// Row level security only lets a client write their own "My workouts" programme and their own days; these actions add Adam's limits.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth";
import { SETS, workingSets } from "@/lib/own-plans";
import { intensifier } from "@/lib/schemas";
import { ownDaysOn } from "@/lib/own-days";
import { ALL_EQUIPMENT, MUSCLES } from "@/lib/options";
import { COACH_NAME } from "@/lib/brand";

const uuid = z.string().uuid();
const NEEDS_SQL = `This needs a quick update on ${COACH_NAME}'s side first. Please try again later.`;
const PAID = `New things can't be saved on your account right now. See Account, or message ${COACH_NAME}.`;

/** Own workouts are for every client. Adam's programme stays the plan; theirs sit alongside it in My workouts. */
async function anyClient() {
  const ctx = await requireProfile();
  if (!["active", "trial", "self_guided", "paused"].includes(ctx.profile.status)) redirect("/app");
  return ctx;
}

/** Own meal days: self-guided clients, and coaching clients unless Adam has switched them off (0053). */
async function ownDaysClient() {
  const ctx = await requireProfile();
  if (ctx.profile.role !== "client" || !(await ownDaysOn(ctx.supabase, ctx.profile))) redirect("/app/food");
  return ctx;
}

const errText = (e: { code?: string } | null) => (e?.code === "42501" ? PAID : e?.code === "42703" || e?.code === "PGRST204" ? NEEDS_SQL : "Couldn't save that. Please try again.");

/** The client's own "My workouts" programme, made the first time they need it. Never live, so Adam's plan stays the plan. */
async function ownProgramme(supabase: SupabaseClient, userId: string): Promise<{ id?: string; error?: string }> {
  const { data: got, error: readErr } = await supabase.from("programmes").select("id").eq("client_id", userId).eq("client_made", true).limit(1).maybeSingle();
  if (readErr) return { error: errText(readErr) };
  if (got) return { id: got.id as string };
  const { data, error } = await supabase.from("programmes").insert({ client_id: userId, name: "My workouts", client_made: true, is_live: false }).select("id").single();
  return error || !data ? { error: errText(error) } : { id: data.id as string };
}

async function ownWorkout(supabase: SupabaseClient, userId: string, id: string) {
  const { data } = await supabase.from("workouts").select("id, name, draft, programme_id, programmes!inner(client_made)").eq("id", id).eq("client_id", userId).eq("programmes.client_made", true).maybeSingle();
  return data as { id: string; name: string; draft: boolean; programme_id: string } | null;
}

async function libraryInfo(supabase: SupabaseClient, ids: string[]) {
  if (!ids.length) return new Map<string, { name: string; muscle: string }>();
  const { data } = await supabase.from("exercises").select("id, name, muscle").in("id", ids);
  return new Map((data ?? []).map((e) => [e.id as string, { name: e.name as string, muscle: e.muscle as string }]));
}

// ---------- workouts ----------

const workoutInput = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(1, "Give it a name").max(60),
  exercises: z
    .array(
      z.object({
        exercise_id: uuid,
        work_sets: z.number().int().min(1).max(8),
        reps_min: z.number().int().min(1).max(100),
        reps_max: z.number().int().min(1).max(100),
        rest_seconds: z.number().int().min(0).max(600),
        intensifier: intensifier.optional(),
        intensifier_on: z.enum(["last", "all"]).optional(),
      }),
    )
    .min(1, "Add at least one exercise")
    .max(20),
});

export async function saveOwnWorkout(input: z.input<typeof workoutInput>): Promise<{ error?: string }> {
  const { supabase, user } = await anyClient();
  const parsed = workoutInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the numbers and try again." };
  const { id, name, exercises } = parsed.data;
  const info = await libraryInfo(supabase, [...new Set(exercises.map((e) => e.exercise_id))]);
  if (exercises.some((e) => !info.has(e.exercise_id))) return { error: "One of those exercises couldn't be found." };
  const sets = workingSets(exercises.map((e) => ({ ...info.get(e.exercise_id)!, work_sets: e.work_sets })));
  if (sets > SETS.max) return { error: `That's ${sets} working sets. Keep it to ${SETS.max} or fewer (abs don't count).` };

  let workoutId = id;
  if (workoutId) {
    const w = await ownWorkout(supabase, user.id, workoutId);
    if (!w) return { error: "That workout couldn't be found." };
    const { error } = await supabase.from("workouts").update({ name, draft: false }).eq("id", workoutId);
    if (error) return { error: errText(error) };
    await supabase.from("workout_exercises").delete().eq("workout_id", workoutId);
  } else {
    const prog = await ownProgramme(supabase, user.id);
    if (!prog.id) return { error: prog.error };
    const { count } = await supabase.from("workouts").select("id", { count: "exact", head: true }).eq("programme_id", prog.id);
    const { data, error } = await supabase.from("workouts").insert({ programme_id: prog.id, client_id: user.id, name, position: count ?? 0 }).select("id").single();
    if (error || !data) return { error: errText(error) };
    workoutId = data.id as string;
  }
  const { error } = await supabase.from("workout_exercises").insert(
    exercises.map((e, i) => ({
      workout_id: workoutId,
      client_id: user.id,
      exercise_id: e.exercise_id,
      position: i,
      warmup_sets: 0,
      work_sets: e.work_sets,
      reps_type: e.reps_min === e.reps_max ? "fixed" : "range",
      reps_min: Math.min(e.reps_min, e.reps_max),
      reps_max: Math.max(e.reps_min, e.reps_max),
      effort_type: "RIR",
      effort_value: "1-2",
      rest_seconds: e.rest_seconds,
      intensifier: e.intensifier ?? null,
      intensifier_on: e.intensifier_on ?? "last",
    })),
  );
  if (error) return { error: errText(error) };
  revalidatePath("/app/train");
  redirect(`/app/train?saved=${encodeURIComponent(name)}`);
}

/** Copy one of Adam's workouts into My workouts and open it to edit. */
export async function copyWorkout(form: FormData) {
  const { supabase, user } = await anyClient();
  const id = uuid.safeParse(form.get("workout_id"));
  if (!id.success) redirect("/app/train");
  const { data: w } = await supabase.from("workouts").select("name, workout_exercises(*)").eq("id", id.data).eq("client_id", user.id).maybeSingle();
  if (!w) redirect("/app/train");
  const prog = await ownProgramme(supabase, user.id);
  if (!prog.id) redirect(`/app/train?err=${encodeURIComponent(prog.error ?? "")}`);
  const { count } = await supabase.from("workouts").select("id", { count: "exact", head: true }).eq("programme_id", prog.id);
  const { data: nw, error } = await supabase
    .from("workouts")
    .insert({ programme_id: prog.id, client_id: user.id, name: `${w.name as string} (my version)`.slice(0, 60), position: count ?? 0 })
    .select("id")
    .single();
  if (error || !nw) redirect(`/app/train?err=${encodeURIComponent(errText(error))}`);
  type Ex = { exercise_id: string; position: number; work_sets: number; reps_type: string; reps_min: number | null; reps_max: number | null; rest_seconds: number; linked_to_previous: boolean; warmup_sets: number; tempo: string | null; effort_type: string; effort_value: string | null; intensifier: unknown; intensifier_on: string | null; notes: string | null };
  const list = ((w.workout_exercises as Ex[] | null) ?? []).sort((a, b) => a.position - b.position);
  if (list.length) {
    await supabase.from("workout_exercises").insert(
      list.map((e, i) => ({
        workout_id: nw.id,
        client_id: user.id,
        exercise_id: e.exercise_id,
        position: i,
        warmup_sets: e.warmup_sets,
        work_sets: e.work_sets,
        reps_type: e.reps_type,
        reps_min: e.reps_min,
        reps_max: e.reps_max,
        tempo: e.tempo,
        effort_type: e.effort_type,
        effort_value: e.effort_value,
        rest_seconds: e.rest_seconds,
        linked_to_previous: e.linked_to_previous,
        intensifier: e.intensifier ?? null,
        intensifier_on: e.intensifier_on ?? "last",
        notes: e.notes,
      })),
    );
  }
  redirect(`/app/train/mine/${nw.id}`);
}

export async function deleteOwnWorkout(form: FormData) {
  const { supabase, user } = await anyClient();
  const id = uuid.safeParse(form.get("workout_id"));
  if (id.success && (await ownWorkout(supabase, user.id, id.data))) await supabase.from("workouts").delete().eq("id", id.data);
  revalidatePath("/app/train");
  redirect("/app/train?removed=1");
}

/** An empty workout: exercises get added as they go, and it can be saved at the end. */
export async function startEmptyWorkout() {
  const { supabase, user, profile } = await anyClient();
  const prog = await ownProgramme(supabase, user.id);
  if (!prog.id) redirect(`/app/train?err=${encodeURIComponent(prog.error ?? "")}`);
  // Any earlier empty workout that was never finished goes.
  await supabase.from("workouts").delete().eq("programme_id", prog.id).eq("draft", true);
  const label = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: profile.time_zone || "Europe/London" });
  const { data, error } = await supabase.from("workouts").insert({ programme_id: prog.id, client_id: user.id, name: `Workout, ${label}`, draft: true, position: 999 }).select("id").single();
  if (error || !data) redirect(`/app/train?err=${encodeURIComponent(errText(error))}`);
  redirect(`/app/train/${data.id}`);
}

export async function addExerciseToWorkout(input: { workoutId: string; exerciseId: string }): Promise<{ error?: string }> {
  const { supabase, user } = await anyClient();
  const w = uuid.safeParse(input.workoutId);
  const e = uuid.safeParse(input.exerciseId);
  if (!w.success || !e.success || !(await ownWorkout(supabase, user.id, w.data))) return { error: "Couldn't add that." };
  const { data: have } = await supabase.from("workout_exercises").select("work_sets, position, exercise:exercises!workout_exercises_exercise_id_fkey(name, muscle)").eq("workout_id", w.data);
  type Have = { work_sets: number; position: number; exercise: { name: string; muscle: string } | null };
  const rows = (have ?? []) as unknown as Have[];
  const info = (await libraryInfo(supabase, [e.data])).get(e.data);
  if (!info) return { error: "That exercise couldn't be found." };
  const now = workingSets(rows.map((r) => ({ name: r.exercise?.name ?? "", muscle: r.exercise?.muscle, work_sets: r.work_sets })));
  const add = workingSets([{ ...info, work_sets: SETS.sets }]);
  if (now + add > SETS.max) return { error: `That would take you past ${SETS.max} working sets. That's plenty for one session. Abs don't count, so you can still add those.` };
  const { error } = await supabase.from("workout_exercises").insert({
    workout_id: w.data,
    client_id: user.id,
    exercise_id: e.data,
    position: rows.reduce((a, r) => Math.max(a, r.position + 1), 0),
    warmup_sets: 0,
    work_sets: SETS.sets,
    reps_type: "range",
    reps_min: SETS.repsMin,
    reps_max: SETS.repsMax,
    effort_type: "RIR",
    effort_value: "1-2",
    rest_seconds: SETS.rest,
  });
  if (error) return { error: errText(error) };
  revalidatePath(`/app/train/${w.data}`);
  return {};
}

/** After an empty workout: keep it in My workouts under a name, or let it go (the log stays either way). */
export async function keepWorkout(form: FormData) {
  const { supabase, user } = await anyClient();
  const id = uuid.safeParse(form.get("workout_id"));
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  if (!id.success || !(await ownWorkout(supabase, user.id, id.data))) redirect("/app/train");
  if (form.get("keep") === "1") {
    await supabase.from("workouts").update({ draft: false, name: name || "My workout", position: 0 }).eq("id", id.data);
    revalidatePath("/app/train");
    redirect(`/app/train?saved=${encodeURIComponent(name || "My workout")}`);
  }
  await supabase.from("workouts").delete().eq("id", id.data);
  revalidatePath("/app/train");
  redirect("/app/train?done=Your%20workout");
}

// ---------- meal days ----------

async function livePlan(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from("nutrition_plans").select("id").eq("client_id", userId).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

const dayInput = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(1, "Give your day a name").max(40),
  based_on: uuid,
  meals: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        items: z.array(z.object({ food_id: uuid, grams: z.number().positive().max(5000) })).max(20),
      }),
    )
    .min(1)
    .max(8),
});

export async function saveOwnDay(input: z.input<typeof dayInput>): Promise<{ error?: string }> {
  const { supabase, user } = await ownDaysClient();
  const parsed = dayInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the amounts and try again." };
  const { id, name, based_on, meals } = parsed.data;
  if (!meals.some((m) => m.items.length)) return { error: "Add some food first." };
  const planId = await livePlan(supabase, user.id);
  if (!planId) return { error: "You don't have a plan yet." };
  const { data: base } = await supabase.from("day_types").select("id").eq("id", based_on).eq("plan_id", planId).maybeSingle();
  if (!base) return { error: "Pick which of your days this one follows." };

  let dayId = id;
  if (dayId) {
    const { data, error } = await supabase.from("day_types").update({ name, based_on }).eq("id", dayId).eq("client_id", user.id).eq("client_made", true).select("id").maybeSingle();
    if (error || !data) return { error: error ? errText(error) : "That day couldn't be found." };
    await supabase.from("plan_meals").delete().eq("day_type_id", dayId);
  } else {
    const { data, error } = await supabase.from("day_types").insert({ plan_id: planId, client_id: user.id, name, based_on, client_made: true, position: 100 }).select("id").single();
    if (error || !data) return { error: errText(error) };
    dayId = data.id as string;
  }
  for (const [i, m] of meals.entries()) {
    const { data: meal, error } = await supabase.from("plan_meals").insert({ day_type_id: dayId, client_id: user.id, name: m.name, position: i }).select("id").single();
    if (error || !meal) return { error: errText(error) };
    if (m.items.length) {
      const { error: itemErr } = await supabase.from("plan_meal_items").insert(m.items.map((it, j) => ({ meal_id: meal.id, client_id: user.id, food_id: it.food_id, grams: it.grams, position: j })));
      if (itemErr) return { error: errText(itemErr) };
    }
  }
  revalidatePath("/app/food");
  redirect(`/app/food/days?saved=${encodeURIComponent(name)}`);
}

export async function deleteOwnDay(form: FormData) {
  const { supabase, user } = await ownDaysClient();
  const id = uuid.safeParse(form.get("day_id"));
  if (id.success) await supabase.from("day_types").delete().eq("id", id.data).eq("client_id", user.id).eq("client_made", true);
  revalidatePath("/app/food");
  redirect("/app/food/days?removed=1");
}

/** Follow one of their own days today (or the day being looked at). */
export async function followOwnDay(form: FormData) {
  const { supabase, user } = await ownDaysClient();
  const id = uuid.safeParse(form.get("day_id"));
  const date = String(form.get("date") ?? "");
  if (!id.success || !/^\d{4}-\d{2}-\d{2}$/.test(date)) redirect("/app/food");
  await supabase.from("nutrition_days").upsert({ client_id: user.id, log_date: date, day_type_id: id.data }, { onConflict: "client_id,log_date" });
  revalidatePath("/app/food");
  redirect(`/app/food?d=${date}`);
}

// ---------- own exercises (0063_own_exercises.sql) ----------

const ownExerciseInput = z.object({
  name: z.string().trim().min(2, "Give it a name").max(80),
  muscle: z.enum(MUSCLES as [string, ...string[]], { message: "Pick the main muscle group" }),
  equipment: z.array(z.string()).max(30),
});

/**
 * A client adds an exercise that isn't in the library. Only they and Adam can see it.
 * If one with that name is already there for them, that one is used instead.
 */
export async function addOwnExercise(input: z.input<typeof ownExerciseInput>): Promise<{ exercise?: { id: string; name: string; muscle: string; equipment: string[] }; error?: string }> {
  const { supabase, user } = await anyClient();
  const parsed = ownExerciseInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details and try again." };
  const name = parsed.data.name.charAt(0).toUpperCase() + parsed.data.name.slice(1);
  const equipment = parsed.data.equipment.filter((k) => (ALL_EQUIPMENT as string[]).includes(k));
  const cols = "id, name, muscle, equipment";
  const same = async () => {
    const { data } = await supabase.from("exercises").select(cols).ilike("name", name.replace(/[\\%_]/g, (c) => `\\${c}`)).limit(1).maybeSingle();
    return data as { id: string; name: string; muscle: string; equipment: string[] } | null;
  };
  const found = await same();
  if (found) return { exercise: found };
  const insert = (n: string) => supabase.from("exercises").insert({ name: n, muscle: parsed.data.muscle, equipment, owner_id: user.id }).select(cols).single();
  let { data, error } = await insert(name);
  // Names are unique across everyone, so another client may already have one called this.
  if (error?.code === "23505") ({ data, error } = await insert(`${name} (mine)`.slice(0, 80)));
  if (error || !data) return { error: errText(error) };
  return { exercise: data as { id: string; name: string; muscle: string; equipment: string[] } };
}

/** Set or clear the intensifier on an exercise in the client's own (or empty) workout, from the workout screen. */
export async function setOwnIntensifier(input: { workoutId: string; rowId: string; intensifier: unknown; intensifier_on: "last" | "all" }): Promise<{ error?: string }> {
  const { supabase, user } = await anyClient();
  const w = uuid.safeParse(input.workoutId);
  const r = uuid.safeParse(input.rowId);
  const i = intensifier.safeParse(input.intensifier);
  if (!w.success || !r.success || !i.success || !(await ownWorkout(supabase, user.id, w.data))) return { error: "Couldn't save that." };
  const { error } = await supabase
    .from("workout_exercises")
    .update({ intensifier: i.data, intensifier_on: input.intensifier_on === "all" ? "all" : "last" })
    .eq("id", r.data)
    .eq("workout_id", w.data);
  if (error) return { error: errText(error) };
  revalidatePath(`/app/train/${w.data}`);
  return {};
}
