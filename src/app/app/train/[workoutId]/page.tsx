import { hasGuide } from "@/lib/new-client-guide-server";
import { notFound, redirect } from "next/navigation";
import { exercisesFor } from "@/lib/exercise-scope";
import { loadMuscles } from "@/lib/muscles-load";
import { needsGpCheck } from "@/lib/trial-server";
import { requireClientView } from "@/lib/auth";
import type { IntensifierPart, PlanExercise } from "@/lib/training";
import { demoSource, type DemoFields } from "@/lib/demos";
import { workoutxReady } from "@/lib/workoutx";
import { Tracker, type TrackerExercise, type TrackerLibExercise } from "./Tracker";
import { PdfDownload } from "@/components/PdfDownload";
import { todayIn } from "@/lib/nutrition";
import { nextHoliday } from "@/lib/stage-server";
import { HOLIDAY_TRAIN, holidayKit, holidaySwap } from "@/lib/stage";
import { better, keepsBest, lastPair, measureOf, readAthlete, type SetNumbers } from "@/lib/athlete";
import Link from "next/link";
import { AddExercise } from "./AddExercise";
import { loadFeatures } from "@/lib/features-server";
import { earliestSince, loadProgHistory, targetFor } from "@/lib/progression-server";
import { RAMP_SETS, blockSetting, blocksFor, rampIndex, readWarmSettings } from "@/lib/warmups";

export default async function WorkoutPage({ params }: { params: Promise<{ workoutId: string }> }) {
  const { workoutId } = await params;
  const { supabase, user, profile, mode } = await requireClientView();
  // The coach logging this with the client in person: no set videos or changes to their own workouts.
  const byCoach = mode === "view";
  // Speed: everything that doesn't depend on another answer is fetched in one go.
  const [gpCheck, f, { data: w }, lib, { data: plan }, { holiday, away }, { data: cs }] = await Promise.all([
    needsGpCheck(supabase, profile),
    // Feature switches (0075).
    loadFeatures(supabase, user.id),
    // "*" so this still works before 0040_own_plans.sql adds workouts.draft.
    supabase.from("workouts").select("*, programmes(*)").eq("id", workoutId).maybeSingle(),
    exercisesFor<unknown>(supabase, "id, name, muscle, equipment, demo_url, demo_path, wx_female, wx_male", user.id),
    supabase
      .from("workout_exercises")
      .select("*, exercise:exercises!workout_exercises_exercise_id_fkey(id, name, muscle, equipment, demo_url, demo_path, wx_female, wx_male, cues)")
      .eq("workout_id", workoutId)
      .order("position"),
    nextHoliday(supabase, user.id, todayIn(profile.time_zone)),
    // Warm-up, cool-down and extra mobility settings (0054_warmups.sql adds Adam's switches).
    supabase.from("client_settings").select("*").eq("client_id", user.id).maybeSingle(),
  ]);
  // Athletes (0099): sessions split into blocks, and boxes that fit the exercise.
  const athlete = !!readAthlete((cs as Record<string, unknown> | null)?.athlete);
  if (gpCheck) redirect("/app/train");
  if (!w) notFound();
  // The client's own workout (or an empty one started today): exercises they add are saved to it.
  // On Adam's workouts, sets and exercises they add are for this session only (kept on the phone until Finish).
  const own = !!(w.programmes as { client_made?: boolean } | null)?.client_made;
  type LibRow = DemoFields & { id: string; name: string; muscle: string; equipment: string[] | null };
  const library: TrackerLibExercise[] = ((lib ?? []) as LibRow[]).map((e) => ({
    id: e.id,
    name: e.name,
    muscle: e.muscle,
    equipment: e.equipment ?? [],
    cues: null, // left out to keep the page light; the demo still plays
    has_demo: demoSource(e, workoutxReady()) !== "none",
  }));

  // Holiday mode: swap anything needing kit they won't have for the closest exercise for the same muscle.
  type Lib = DemoFields & { id: string; name: string; muscle: string; equipment: string[]; cues: string | null };
  const kit = away && holiday ? holidayKit(holiday.train) : null;
  const swaps = new Map<string, Lib>(); // workout_exercise id -> replacement
  if (kit) {
    const lib = await exercisesFor<unknown>(supabase, "id, name, muscle, equipment, demo_url, demo_path, wx_female, wx_male, cues", user.id);
    const library = ((lib ?? []) as Lib[]).map((e) => ({ ...e, equipment: e.equipment ?? [] }));
    const taken = new Set((plan ?? []).map((p) => (p.exercise as Lib).id));
    (plan ?? []).forEach((p) => {
      const ex = p.exercise as Lib;
      const sw = holidaySwap({ ...ex, equipment: ex.equipment ?? [] }, kit, library, taken) as Lib | null;
      if (sw) {
        swaps.set(p.id as string, sw);
        taken.add(sw.id);
      }
    });
  }
  const shown = (p: { id: unknown; exercise: unknown }) => swaps.get(p.id as string) ?? (p.exercise as Lib);
  const names = (plan ?? []).map((p) => shown(p).name);
  // Last time's numbers for each exercise, from the most recent log that has it.
  // intensifier_parts arrives with 0024_intensifier_logs.sql; until that's run, read without it.
  type PrevRow = SetNumbers & { exercise_name: string; set_kind: string; set_number: number; log_id: string; intensifier_parts?: IntensifierPart[] | null };
  const readPrev = (cols: string) =>
    supabase.from("set_logs").select(cols).eq("client_id", user.id).in("exercise_name", names).order("created_at", { ascending: false }).limit(400);
  // Last time's numbers and the muscles worked (chips under each exercise; empty until 0061_exercise_guides.sql is run), at once.
  const measureFor = new Map((plan ?? []).map((p) => [shown(p).name, athlete ? measureOf({ name: shown(p).name, reps_type: p.reps_type as string }) : ("lift" as const)]));
  const timed = names.filter((x) => keepsBest(measureFor.get(x) ?? "lift", x));
  const [prev, muscles, bests] = await Promise.all([
    names.length
      ? readPrev(`exercise_name, set_kind, set_number, weight_kg, reps, created_at, log_id, intensifier_parts${athlete ? ", secs, cm, metres" : ""}`).then(
          async (first) => ((first.error ? (await readPrev("exercise_name, set_kind, set_number, weight_kg, reps, created_at, log_id")).data : first.data) ?? []) as unknown as PrevRow[],
        )
      : Promise.resolve([] as PrevRow[]),
    loadMuscles(supabase, (plan ?? []).map((p) => (swaps.get(p.id as string)?.id ?? (p as { exercise_id: string }).exercise_id) as string)),
    // Their best ever sprint time or jump, for "New best".
    timed.length
      ? supabase.from("set_logs").select("exercise_name, secs, cm").eq("client_id", user.id).in("exercise_name", timed).or("secs.gt.0,cm.gt.0").order("created_at", { ascending: false }).limit(1000)
      : Promise.resolve({ data: null }),
  ]);
  const best: Record<string, number> = {};
  (bests.data ?? []).forEach((r) => {
    const m = measureFor.get(r.exercise_name as string) ?? "lift";
    const v = Number(m === "time" ? r.secs : r.cm);
    if (v > 0 && (best[r.exercise_name] === undefined || better(m, v, best[r.exercise_name]))) best[r.exercise_name] = v;
  });
  const lastLog = new Map<string, string>();
  prev.forEach((s) => !lastLog.has(s.exercise_name) && lastLog.set(s.exercise_name, s.log_id));
  const lastSets: Record<string, Record<string, string>> = {};
  const lastParts: Record<string, Record<string, IntensifierPart[]>> = {};
  prev.forEach((s) => {
    if (lastLog.get(s.exercise_name) !== s.log_id) return;
    const pair = lastPair(measureFor.get(s.exercise_name) ?? "lift", s);
    if (pair) (lastSets[s.exercise_name] ??= {})[`${s.set_kind}${s.set_number}`] = pair;
    if (Array.isArray(s.intensifier_parts) && s.intensifier_parts.length) (lastParts[s.exercise_name] ??= {})[`${s.set_kind}${s.set_number}`] = s.intensifier_parts;
  });

  const exercises: TrackerExercise[] = (plan ?? []).map((p) => {
    const ex = shown(p);
    const swapped = swaps.has(p.id as string);
    return {
      ...(p as unknown as PlanExercise),
      ...(swapped ? { exercise_id: ex.id } : {}),
      ...(f.intensifiers ? {} : { intensifier: null }),
      id: p.id as string,
      name: ex.name,
      muscle: ex.muscle,
      equipment: ex.equipment ?? [],
      has_demo: demoSource(ex, workoutxReady()) !== "none",
      cues: ex.cues,
      last: lastSets[ex.name] ?? {},
      best: best[ex.name] ?? null,
      lastParts: lastParts[ex.name] ?? {},
      swappedFrom: swapped ? (p.exercise as Lib).name : null,
    };
  });
  exercises.forEach((e) => Object.assign(e, muscles[e.exercise_id] ?? {}));
  // Auto progression (0090): this week's weight, worked out from what they've logged since it was set.
  const progRows = (plan ?? []).filter((p) => !swaps.has(p.id as string) && (p as { progression?: unknown }).progression);
  if (progRows.length) {
    const hist = await loadProgHistory(supabase, user.id, exercises.filter((e) => progRows.some((p) => p.id === e.id)).map((e) => e.name), earliestSince(progRows));
    exercises.forEach((e, i) => {
      const row = progRows.find((p) => p.id === e.id);
      const t = row ? targetFor(row as unknown as Parameters<typeof targetFor>[0], hist.sessions[e.name]) : null;
      if (!t || t.target.kind === "done") return;
      const { target, prog } = t;
      exercises[i] = {
        ...e,
        target,
        progType: prog.type,
        // A % week sets its own sets and reps.
        ...(prog.type === "pct" ? { work_sets: target.sets, reps_type: "fixed" as const, reps_min: target.reps, reps_max: null, film_set: e.film_set && e.film_set <= target.sets ? e.film_set : null } : {}),
        ...(target.rir !== null ? { effort_type: "RIR" as const, effort_value: String(target.rir) } : {}),
      };
    });
  }
  // Warm-up, cool-down and extra mobility, built from this session's muscles.
  const warmSettings = readWarmSettings(cs as Record<string, unknown> | null);
  const session = exercises.map((e) => {
    const p = (plan ?? []).find((x) => x.id === e.id);
    const ex = p ? shown(p) : null;
    return { name: e.name, muscle: e.muscle, work_sets: e.work_sets, warmup_sets: e.warmup_sets, reps_type: e.reps_type, equipment: ex?.equipment ?? [] };
  });
  const blocks = !f.warmups ? { warm: null, cool: null, mobility: null } : blocksFor(session, warmSettings, blockSetting(w.warmup), blockSetting(w.cooldown), w.name);
  // Two lighter build-up sets on the first lift, if Adam hasn't set any.
  const ramp = f.warmups && warmSettings.ramp_sets ? rampIndex(session) : -1;
  if (ramp >= 0) exercises[ramp] = { ...exercises[ramp], warmup_sets: RAMP_SETS, rampHints: true };
  const moveDemos: Record<string, string> = {};
  library.forEach((e) => e.has_demo && (moveDemos[e.name.toLowerCase()] = e.id));

  const holidayNote =
    away && holiday && kit
      ? swaps.size
        ? `Holiday mode: ${HOLIDAY_TRAIN[holiday.train].label.toLowerCase()} versions swapped in. Same sets and reps.`
        : "Holiday mode is on. Nothing here needed swapping."
      : null;

  return (
    <>
      {own && w.draft && !exercises.length ? (
        <p className="alert" style={{ margin: 0 }}>
          Add your first exercise below. Add more as you go, then tap Finish workout at the end.
        </p>
      ) : null}
      <Tracker athlete={athlete} split={athlete && !own} workoutId={w.id} name={w.name} notes={w.notes} exercises={exercises} userId={user.id} holidayNote={holidayNote} videos={f.videos && !byCoach && profile.status !== "self_guided"}
        extra={own && !byCoach ? <AddExercise workoutId={w.id} library={library.filter((e) => e.muscle !== "Mobility").map(({ id, name, muscle, equipment }) => ({ id, name, muscle, equipment }))} startOpen={!!w.draft && !exercises.length} /> : null}
        library={own ? undefined : library.filter((e) => e.muscle !== "Mobility")}
        swapLibrary={f.swap ? library.filter((e) => e.muscle !== "Mobility" && e.muscle !== "Cardio") : undefined}
        blocks={exercises.length ? blocks : undefined}
        moveDemos={moveDemos}
        weightHelp={!byCoach && (await hasGuide(profile))}
        ownIntensifiers={own && !byCoach && f.intensifiers && f.clientint}
        action={<PdfDownload href={`/api/pdf?client=${user.id}&kind=workout&workout=${w.id}`} label="Download this workout" title="Save this workout" />}
      />
      {own && !w.draft && !byCoach ? (
        <Link href={`/app/train/mine/${w.id}`} className="btn small" style={{ alignSelf: "center" }}>
          Edit this workout
        </Link>
      ) : null}
    </>
  );
}
