"use server";

import { inFolder } from "@/lib/paths";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireClientView, requireCoach, requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { planExercise, warmBlock } from "@/lib/schemas";
import { SEASONS, SPORTS, readAthlete } from "@/lib/athlete";
import { canProgress, kgText, readProgression } from "@/lib/progression";
import { earliestSince, loadProgHistory, targetFor } from "@/lib/progression-server";

const uuid = z.string().uuid();

function trainingPath(clientId: string) {
  return `/coach/clients/${clientId}/training`;
}

// ---------- coach ----------

export async function createProgramme(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.parse(form.get("client_id"));
  const { data: prog, error } = await supabase.from("programmes").insert({ client_id: clientId, name: "Training programme" }).select("id").single();
  if (error || !prog) throw new Error("Couldn't create the programme");
  await supabase.from("workouts").insert({ programme_id: prog.id, client_id: clientId, name: "Day 1", position: 0 });
  revalidatePath(trainingPath(clientId));
}

export async function addWorkout(form: FormData) {
  const { supabase } = await requireCoach();
  const programmeId = uuid.parse(form.get("programme_id"));
  const { data: prog } = await supabase.from("programmes").select("client_id").eq("id", programmeId).single();
  if (!prog) return;
  const { count } = await supabase.from("workouts").select("id", { count: "exact", head: true }).eq("programme_id", programmeId);
  const { data: w } = await supabase
    .from("workouts")
    .insert({ programme_id: programmeId, client_id: prog.client_id, name: `Day ${(count ?? 0) + 1}`, position: count ?? 0 })
    .select("id")
    .single();
  redirect(`${trainingPath(prog.client_id)}?w=${w?.id ?? ""}`);
}

/** A copy of one session at the end of the same programme, with its exercises, warm-up and cool-down. No set days, so it doesn't clash. */
export async function duplicateWorkout(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("workout_id"));
  const { data: w } = await supabase.from("workouts").select("*").eq("id", id).single();
  if (!w) return;
  const { count } = await supabase.from("workouts").select("id", { count: "exact", head: true }).eq("programme_id", w.programme_id);
  const { id: _id, created_at: _c, updated_at: _u, ...rest } = w;
  void _id;
  void _c;
  void _u;
  const row = { ...rest, name: `${w.name} copy`.slice(0, 60), position: count ?? 0, ...("weekdays" in w ? { weekdays: [] } : {}) };
  const { data: copy } = await supabase.from("workouts").insert(row).select("id").single();
  if (!copy) redirect(`${trainingPath(w.client_id)}?w=${id}`);
  const { data: ex } = await supabase.from("workout_exercises").select("*").eq("workout_id", id).order("position");
  if (ex?.length) {
    const rows = ex.map(({ id: _e, created_at: _ec, ...e }) => (void _e, void _ec, { ...e, workout_id: copy.id }));
    const { error } = await supabase.from("workout_exercises").insert(rows);
    if (error) {
      await supabase.from("workouts").delete().eq("id", copy.id);
      redirect(`${trainingPath(w.client_id)}?w=${id}`);
    }
  }
  revalidatePath(trainingPath(w.client_id));
  redirect(`${trainingPath(w.client_id)}?w=${copy.id}`);
}

export async function deleteWorkout(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("workout_id"));
  const { data: w } = await supabase.from("workouts").select("client_id").eq("id", id).single();
  await supabase.from("workouts").delete().eq("id", id);
  if (w) redirect(trainingPath(w.client_id));
}

export async function setProgrammeLive(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("programme_id"));
  const live = form.get("live") === "true";
  const { data } = await supabase.from("programmes").update({ is_live: live }).eq("id", id).select("client_id").single();
  if (data) revalidatePath(trainingPath(data.client_id));
}

/** Put a workout on set weekdays (1 Monday .. 7 Sunday). Empty means any day. */
export async function setWorkoutDays(workoutId: string, days: number[]): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(workoutId);
  const list = z.array(z.number().int().min(1).max(7)).max(7).safeParse(days);
  if (!id.success || !list.success) return { error: "Something went wrong. Please refresh and try again." };
  const weekdays = [...new Set(list.data)].sort();
  const { data, error } = await supabase.from("workouts").update({ weekdays }).eq("id", id.data).select("client_id").single();
  if (error?.code === "42703" || error?.code === "PGRST204") return { error: "Days need a quick database update first: run 0016_workout_days.sql in Supabase." };
  if (error || !data) return { error: "Couldn't save the days. Please try again." };
  revalidatePath(trainingPath(data.client_id));
  revalidatePath("/app/train");
  return {};
}

/** Edit the programme's name and the note the client sees at the top of Train. */
export async function updateProgramme(_prev: { ok?: boolean; error?: string }, form: FormData): Promise<{ ok?: boolean; error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("programme_id"));
  if (!id.success) return { error: "Something went wrong. Please refresh and try again." };
  const name = String(form.get("name") ?? "").trim().slice(0, 80) || "Training programme";
  const notes = String(form.get("notes") ?? "").trim().slice(0, 2000) || null;
  const { data, error } = await supabase.from("programmes").update({ name, notes }).eq("id", id.data).select("client_id").single();
  if (error || !data) {
    console.error("updateProgramme", error);
    return { error: "Couldn't save. Please refresh and try again." };
  }
  revalidatePath(trainingPath(data.client_id));
  return { ok: true };
}

const saveSchema = z.object({ workoutId: uuid, name: z.string().trim().min(1).max(60), exercises: z.array(planExercise).max(40) });

export async function saveWorkout(input: z.input<typeof saveSchema>): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: "Some of the numbers aren't valid. Check the highlighted exercise." };
  const { workoutId, name, exercises } = parsed.data;
  const { data: w } = await supabase.from("workouts").select("client_id").eq("id", workoutId).single();
  if (!w) return { error: "That session no longer exists." };
  await supabase.from("workouts").update({ name }).eq("id", workoutId);
  // Replace the session's exercises. Past logs keep their own copy of names and numbers.
  const { error: delError } = await supabase.from("workout_exercises").delete().eq("workout_id", workoutId);
  if (delError) return { error: "Couldn't save. Please try again." };
  if (exercises.length) {
    const rows = exercises.map(({ progression, block, ...e }, i) => {
      // Only sent when set, so saving still works before 0090_progression.sql is run.
      const prog = progression && canProgress(e.reps_type) ? readProgression(progression) : null;
      return {
        ...e,
        ...(prog ? { progression: prog } : {}),
        // The same for the block (0099_athlete_setup.sql).
        ...(block ? { block } : {}),
        linked_to_previous: i === 0 ? false : e.linked_to_previous,
        film_set: e.film_set && e.film_set <= e.work_sets ? e.film_set : null,
        workout_id: workoutId,
        client_id: w.client_id,
        position: i,
      };
    });
    let { error } = await supabase.from("workout_exercises").insert(rows);
    if (error && rows.some((r) => "block" in r) && (error.code === "PGRST204" || error.code === "42703")) {
      rows.forEach((r) => delete r.block);
      ({ error } = await supabase.from("workout_exercises").insert(rows));
    }
    if (error && rows.some((r) => "progression" in r) && (error.code === "PGRST204" || error.code === "42703")) {
      // The column isn't there yet: save without progression so nothing else is lost.
      await supabase.from("workout_exercises").insert(rows.map(({ progression: _p, ...r }) => (void _p, r)));
      revalidatePath(trainingPath(w.client_id));
      return { error: "Saved, but progression needs the 0090_progression.sql update run on the database first." };
    }
    if (error) return { error: "Couldn't save. Please try again." };
  }
  revalidatePath(trainingPath(w.client_id));
  return {};
}

export async function markLogSeen(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("log_id"));
  const { data } = await supabase.from("workout_logs").update({ coach_seen_at: new Date().toISOString() }).eq("id", id).select("client_id").single();
  if (data) {
    revalidatePath(`/coach/clients/${data.client_id}/training`);
    revalidatePath(`/coach/clients/${data.client_id}/diary`);
  }
}

/** Adam keeps a set video past the 8-week tidy-up, or lets it go again. */
export async function keepSetVideo(form: FormData) {
  const { supabase } = await requireCoach();
  const path = z.string().min(3).max(300).parse(form.get("path"));
  const keep = form.get("keep") === "1";
  const { data } = await supabase.from("set_logs").update({ video_keep: keep }).eq("video_path", path).select("client_id");
  if (data?.[0]) {
    revalidatePath(trainingPath(data[0].client_id as string));
    revalidatePath(`/coach/clients/${data[0].client_id}/compare`);
    revalidatePath(`/coach/clients/${data[0].client_id}/diary`);
  }
}

// ---------- client ----------

/** Athletes: a sprint in seconds, a jump in cm, a carry in metres (0099_athlete_setup.sql). Only sent when there's one to save. */
const measures = {
  secs: z.number().min(0).max(3600).nullable().optional(),
  cm: z.number().min(0).max(2000).nullable().optional(),
  metres: z.number().min(0).max(20000).nullable().optional(),
};

const setLog = z.object({
  // Null for an exercise the client added for this session only.
  workout_exercise_id: uuid.nullable(),
  /** A set or exercise the client added today, on top of the plan (0050_client_extras.sql). */
  added: z.boolean().optional(),
  exercise_name: z.string().max(120),
  set_kind: z.enum(["warmup", "work"]),
  set_number: z.number().int().min(1).max(30),
  weight_kg: z.number().min(0).max(1000).nullable(),
  reps: z.number().int().min(0).max(1000).nullable(),
  ...measures,
  intensifier_done: z.boolean(),
  intensifier_parts: z
    .array(z.object({ weight_kg: z.number().min(0).max(1000).nullable(), reps: z.number().int().min(0).max(1000).nullable() }))
    .max(12)
    .nullable()
    .optional(),
  video_path: z.string().max(300).nullable(),
});

const finishSchema = z.object({
  workoutId: uuid,
  startedAt: z.string().datetime(),
  note: z.string().max(2000).nullable(),
  sets: z.array(setLog).max(300),
  warm: z.record(z.enum(["warmup", "cooldown", "mobility"]), z.enum(["done", "part", "skipped"])).nullable().optional(),
});

export async function finishWorkout(input: z.input<typeof finishSchema>): Promise<{ error?: string }> {
  const view = await requireClientView();
  const { user } = view;
  // The coach logging a session with a client in person ("View as client", on a workout).
  // The rows are the client's, so they're written with the server key, only after checking it's the coach
  // and the workout is that client's. Clients still save through their own sign-in, with row level security.
  const byCoach = view.mode === "view" && view.viewer.role === "coach";
  const supabase = byCoach ? adminClient() : view.supabase;
  if (!supabase) return { error: "Logging for a client needs the SUPABASE_SERVICE_ROLE_KEY setting in Vercel." };
  const parsed = finishSchema.safeParse(input);
  if (!parsed.success) return { error: "Something in this workout couldn't be saved. Check the numbers and try again." };
  const { workoutId, startedAt, note, sets, warm } = parsed.data;
  // "*" so this works before 0040_own_plans.sql adds workouts.draft.
  const { data: w } = await supabase.from("workouts").select("*").eq("id", workoutId).single();
  if (!w) return { error: "This session isn't in your programme any more." };
  if (byCoach && w.client_id !== user.id) return { error: "This session isn't in their programme." };
  if (byCoach && sets.some((s) => s.video_path)) return { error: "Videos can't be added when logging for a client." };
  // Videos must be in the client's own folder.
  if (sets.some((s) => s.video_path && !inFolder(s.video_path, user.id))) return { error: "That video couldn't be attached." };
  if (sets.filter((s) => s.video_path).length > 6) return { error: "You can send up to 6 videos in one workout." };
  const base = { client_id: user.id, workout_id: workoutId, workout_name: w.name, started_at: startedAt, finished_at: new Date().toISOString(), client_note: note };
  const insertLog = (row: Record<string, unknown>) => supabase.from("workout_logs").insert(row).select("id").single();
  const noColumn = (e: { code?: string } | null) => e?.code === "PGRST204" || e?.code === "42703";
  // Logged by the coach: say so, and it's already seen (he was there).
  const coachBits = byCoach ? { logged_by: view.viewer.id, coach_seen_at: new Date().toISOString() } : {};
  let { data: log, error } = await insertLog({ ...base, ...coachBits, ...(warm ? { warm_done: warm } : {}) });
  // Before 0071_coach_logged.sql is run there's no logged_by column, so save without it.
  if (byCoach && noColumn(error)) ({ data: log, error } = await insertLog({ ...base, coach_seen_at: coachBits.coach_seen_at, ...(warm ? { warm_done: warm } : {}) }));
  // Before 0054_warmups.sql is run there's no warm_done column, so save without it.
  if (warm && noColumn(error)) ({ data: log, error } = await insertLog(byCoach ? { ...base, coach_seen_at: coachBits.coach_seen_at } : base));
  if (error?.code === "42501") return { error: "Your free trial has finished, so new workouts can't be saved. See coaching options on your home screen." };
  if (error || !log) return { error: "Couldn't save your workout. Please try again." };
  if (sets.length) {
    const rows = sets.map((s) => ({ ...s, added: s.added ?? false, intensifier_parts: s.intensifier_parts ?? null, log_id: log.id, client_id: user.id }));
    const missingColumn = (e: { code?: string } | null) => !!e && (e.code === "PGRST204" || e.code === "42703");
    let { error: setError } = await supabase.from("set_logs").insert(rows);
    // Before 0050_client_extras.sql is run there's no "added" column, so save the sets without the flag.
    const noAdded = rows.map(({ added: _a, ...r }) => r);
    if (missingColumn(setError)) ({ error: setError } = await supabase.from("set_logs").insert(noAdded));
    // Before 0024_intensifier_logs.sql is run there's no column for the drops, so save the sets without them.
    if (missingColumn(setError)) {
      ({ error: setError } = await supabase.from("set_logs").insert(noAdded.map(({ intensifier_parts: _p, ...r }) => r)));
    }
    if (setError) {
      await supabase.from("workout_logs").delete().eq("id", log.id);
      return { error: "Couldn't save your sets. Please try again." };
    }
  }
  revalidatePath("/app/train");
  // A self-guided client's empty workout: ask if they want to keep it.
  if (w.draft) redirect(`/app/train/keep/${workoutId}`);
  const next = await nextTimeLine(supabase, user.id, workoutId);
  redirect(`/app/train?done=${encodeURIComponent(w.name)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
}

/** After a workout with auto progression (0090): "Next time: Back squat 105 kg (up 7.5 kg)." */
async function nextTimeLine(supabase: NonNullable<ReturnType<typeof adminClient>>, clientId: string, workoutId: string): Promise<string | null> {
  try {
    const { data: rows, error } = await supabase
      .from("workout_exercises")
      .select("progression, work_sets, reps_type, reps_min, reps_max, effort_type, effort_value, exercise:exercises!workout_exercises_exercise_id_fkey(name)")
      .eq("workout_id", workoutId)
      .not("progression", "is", null)
      .order("position");
    if (error || !rows?.length) return null;
    const named = rows.map((r) => ({ ...r, name: (r.exercise as unknown as { name: string } | null)?.name ?? "" })).filter((r) => r.name);
    const hist = await loadProgHistory(supabase, clientId, named.map((r) => r.name), earliestSince(named));
    const bits = named.flatMap((r) => {
      const t = targetFor(r, hist.sessions[r.name]);
      if (!t) return [];
      const { target } = t;
      if (target.kind === "retest") return [`${r.name}: re-test day`];
      if (target.kind === "done") return [`${r.name}: block done`];
      if (target.kg === null) return [];
      const how = target.kind === "deload" ? "deload" : target.change && target.change > 0 ? `up ${kgText(target.change)} kg` : "same again";
      return [`${r.name} ${kgText(target.kg)} kg (${how})`];
    });
    return bits.length ? bits.join(", ").slice(0, 400) : null;
  } catch {
    return null;
  }
}

// ---------- client: fixing a finished workout ----------

const editSchema = z.object({
  logId: uuid,
  note: z.string().max(2000).nullable(),
  sets: z
    .array(z.object({ id: uuid, weight_kg: z.number().min(0).max(1000).nullable(), reps: z.number().int().min(0).max(1000).nullable(), ...measures }))
    .max(300),
});

/** Fix the kg or reps on sets a client got wrong. Adam sees it as new again. */
export async function updateWorkoutLog(input: z.input<typeof editSchema>): Promise<{ error?: string; ok?: string }> {
  const { supabase, user } = await requireProfile();
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the numbers. Weights are up to 1000 kg and reps are whole numbers." };
  const { logId, note, sets } = parsed.data;
  const { data: log } = await supabase.from("workout_logs").select("id").eq("id", logId).eq("client_id", user.id).maybeSingle();
  if (!log) return { error: "That workout couldn't be found." };
  for (const s of sets) {
    const { id, ...numbers } = s;
    const { error } = await supabase.from("set_logs").update(numbers).eq("id", id).eq("log_id", logId).eq("client_id", user.id);
    if (error) return { error: "Couldn't save your changes. Please try again." };
  }
  const { error } = await supabase.from("workout_logs").update({ client_note: note, coach_seen_at: null }).eq("id", logId).eq("client_id", user.id);
  if (error) return { error: "Couldn't save your changes. Please try again." };
  revalidatePath("/app/train");
  revalidatePath(`/app/train/log/${logId}`);
  return { ok: "Saved. Next time's numbers will use these." };
}

/** Delete a whole workout a client logged by mistake, with its set videos. */
export async function deleteWorkoutLog(form: FormData) {
  const { supabase, user } = await requireProfile();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const { data: sets } = await supabase.from("set_logs").select("video_path").eq("log_id", id.data).eq("client_id", user.id);
  const videos = (sets ?? []).map((s) => s.video_path).filter((p): p is string => !!p && inFolder(p, user.id));
  const { error } = await supabase.from("workout_logs").delete().eq("id", id.data).eq("client_id", user.id);
  if (!error && videos.length) await supabase.storage.from("set-videos").remove(videos);
  revalidatePath("/app/train");
  redirect("/app/train?removed=1");
}

// ---------- coach: warm-ups, cool-downs and extra mobility (0054_warmups.sql) ----------

const needsSql = (e: { code?: string } | null) => !!e && (e.code === "PGRST204" || e.code === "42703");
const SQL_FIRST = "Warm-ups need a quick database update first: run 0054_warmups.sql in Supabase.";

const warmSettingsSchema = z.object({
  warmups: z.boolean(),
  cooldowns: z.boolean(),
  ramp_sets: z.boolean(),
  mobility: z.array(z.enum(["hips", "ankles", "upperback", "shoulders", "hamstrings", "lowerback"])).max(6),
});

/** Adam's switches for one client: warm-ups, cool-downs, build-up sets and extra mobility areas. */
export async function saveWarmSettings(clientId: string, settings: z.input<typeof warmSettingsSchema>): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(clientId);
  const s = warmSettingsSchema.safeParse(settings);
  if (!id.success || !s.success) return { error: "Something went wrong. Please refresh and try again." };
  const { error } = await supabase
    .from("client_settings")
    .upsert({ client_id: id.data, ...s.data, mobility: [...new Set(s.data.mobility)], updated_at: new Date().toISOString() }, { onConflict: "client_id" });
  if (needsSql(error)) return { error: SQL_FIRST };
  if (error) return { error: "Couldn't save. Please try again." };
  revalidatePath(trainingPath(id.data));
  revalidatePath("/app/train", "layout");
  return {};
}

/** One session's warm-up or cool-down: automatic (null), off, or Adam's own moves. */
export async function setWorkoutBlock(workoutId: string, which: "warmup" | "cooldown", setting: z.input<typeof warmBlock>): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(workoutId);
  const w = z.enum(["warmup", "cooldown"]).safeParse(which);
  const s = warmBlock.safeParse(setting);
  if (!id.success || !w.success || !s.success) return { error: "Check each move has a name, then try again." };
  const { data, error } = await supabase.from("workouts").update({ [w.data]: s.data }).eq("id", id.data).select("client_id").single();
  if (needsSql(error)) return { error: SQL_FIRST };
  if (error || !data) return { error: "Couldn't save. Please try again." };
  revalidatePath(trainingPath(data.client_id));
  revalidatePath("/app/train", "layout");
  return {};
}

// ---------- coach: athlete setup (0099_athlete_setup.sql) ----------

const day = z.number().int().min(1).max(7);
const athleteInput = z
  .object({
    sport: z.enum(SPORTS),
    position: z.string().max(40).nullable(),
    season: z.enum(SEASONS),
    since: z.string().max(10).nullable(),
    match_day: day.nullable(),
    club_days: z.array(day).max(7),
  })
  .nullable();

/** Mark a client as an athlete, or change their sport, position and season. Null turns it off. */
export async function saveAthlete(clientId: string, input: z.input<typeof athleteInput>): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(clientId);
  const a = athleteInput.safeParse(input);
  if (!id.success || !a.success) return { error: "Something went wrong. Please refresh and try again." };
  const { error } = await supabase
    .from("client_settings")
    .upsert({ client_id: id.data, athlete: readAthlete(a.data), updated_at: new Date().toISOString() }, { onConflict: "client_id" });
  if (needsSql(error)) return { error: "Athlete setup needs a quick database update first: run 0099_athlete_setup.sql in Supabase." };
  if (error) return { error: "Couldn't save. Please try again." };
  revalidatePath(trainingPath(id.data));
  revalidatePath("/app", "layout");
  return {};
}
