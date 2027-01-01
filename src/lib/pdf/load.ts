// Gathers a client's plan from the database and shapes it for the PDF layout in PlanPdf.tsx.
// Row level security still applies: a client only ever reads their own live plan.
import { loadMealOptions } from "@/lib/meal-options-server";
import { readSupplements, supplementDetail } from "@/lib/supplements";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clientNote } from "@/lib/notes";
import { BLOCK_INFO } from "@/lib/athlete";
import { effortText, groupName, intensifierText, repsText, setLabels, workoutDays, daysText, type Intensifier, type PlanExercise } from "@/lib/training";
import { cookedText, dayTypeLabel, gramsNote, unitsText, forGrams, PORTIONS, showsKj, STYLES, todayIn, type Food, type Style } from "@/lib/nutrition";
import { intensityText, sessionMinutes, type CardioPlan, type CardioSession } from "@/lib/cardio";
import { unpackPicks, weekRange, weekView } from "@/lib/week-plan";
import { loadWeekPlan } from "@/lib/week-plan-server";
import type { PdfCardio, PdfData, PdfDayType, PdfNutrition, PdfProgramme, PdfTheme, PdfWorkout } from "./PlanPdf";

export type PdfKind = PdfData["kind"];

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FULL_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const n = (x: number) => Math.round(x).toLocaleString("en-GB");

export function restText(s: number) {
  if (!s) return "None";
  if (s >= 60 && s % 60 === 0) return `${s / 60} min`;
  if (s > 60 && s % 30 === 0) return `${(s / 60).toFixed(1)} min`;
  return `${s} s`;
}

type ExRow = PlanExercise & { exercise: { name: string } | null };
type WorkoutRow = { id: string; name: string; notes: string | null; weekdays: number[] | null; position: number };

async function loadWorkouts(supabase: SupabaseClient, rows: WorkoutRow[]): Promise<PdfWorkout[]> {
  if (!rows.length) return [];
  const { data } = await supabase
    .from("workout_exercises")
    .select("*, exercise:exercises!workout_exercises_exercise_id_fkey(name)")
    .in(
      "workout_id",
      rows.map((w) => w.id),
    )
    .order("position");
  const byWorkout = new Map<string, ExRow[]>();
  ((data ?? []) as unknown as (ExRow & { workout_id: string })[]).forEach((e) => byWorkout.set(e.workout_id, [...(byWorkout.get(e.workout_id) ?? []), e]));
  return rows.map((w) => {
    const list = byWorkout.get(w.id) ?? [];
    const labels = setLabels(list);
    return {
      name: w.name,
      days: daysText(workoutDays(w)),
      notes: clientNote(w.notes),
      exercises: list.map((e, i) => {
        // Group size, shown on the first exercise of a superset, tri-set or giant set.
        let size = 1;
        if (!e.linked_to_previous || i === 0) while (list[i + size]?.linked_to_previous) size++;
        return {
          label: labels[i],
          group: size > 1 ? groupName(size) : null,
          block: e.block && !e.linked_to_previous && e.block !== list.slice(0, i).reverse().find((x) => !x.linked_to_previous)?.block ? BLOCK_INFO[e.block].label : null,
          name: e.exercise?.name ?? "Exercise",
          warmups: e.warmup_sets,
          sets: e.work_sets,
          reps: repsText(e),
          tempo: e.tempo || null,
          effort: effortText(e) || null,
          rest: restText(e.rest_seconds),
          intensifier: intensifierText(e.intensifier as Intensifier | null, e.intensifier_on) || null,
          notes: clientNote(e.notes),
        };
      }),
    };
  });
}

/** The programme to print. A client gets their live one. The coach gets the one asked for, else live, else the newest. */
async function pickProgramme(supabase: SupabaseClient, clientId: string, asCoach: boolean, programmeId?: string | null) {
  const base = () => supabase.from("programmes").select("id, name, notes, is_live").eq("client_id", clientId);
  if (asCoach && programmeId) return (await base().eq("id", programmeId).maybeSingle()).data;
  const live = (await base().eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
  if (live || !asCoach) return live;
  return (await base().order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
}

async function loadProgramme(supabase: SupabaseClient, prog: { id: string; name: string; notes: string | null }): Promise<{ programme: PdfProgramme; rows: WorkoutRow[] }> {
  const { data } = await supabase.from("workouts").select("id, name, notes, weekdays, position").eq("programme_id", prog.id).order("position");
  const rows = (data ?? []) as WorkoutRow[];
  return { programme: { name: prog.name, notes: clientNote(prog.notes), workouts: await loadWorkouts(supabase, rows) }, rows };
}

type DayRow = {
  name: string;
  weekdays: number[];
  week?: number | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fibre_g: number | null;
  sodium_mg: number | null;
  water_ml: number | null;
  palms: number | null;
  fists: number | null;
  cupped: number | null;
  thumbs: number | null;
  notes: string | null;
  plan_meals: { id: string; name: string; notes: string | null; position: number; plan_meal_items: { grams: number; position: number; food: Food | null }[] }[];
};

async function loadNutrition(supabase: SupabaseClient, clientId: string, asCoach: boolean, country: string | null): Promise<{ nutrition: PdfNutrition; days: DayRow[] } | null> {
  const base = () => supabase.from("nutrition_plans").select("id, style, notes").eq("client_id", clientId);
  let plan = (await base().eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
  if (!plan && asCoach) plan = (await base().order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
  if (!plan) return null;
  const { data } = await supabase
    .from("day_types")
    .select("*, plan_meals(id, name, notes, position, plan_meal_items(grams, position, food:foods(*)))")
    .eq("plan_id", plan.id)
    .order("position");
  const days = (data ?? []) as unknown as DayRow[];
  // Meal options 2 to 5 (0070), listed under each meal.
  const options = await loadMealOptions(supabase, days.flatMap((d) => (d.plan_meals ?? []).map((m) => m.id)));
  const optIds = [...new Set([...options.values()].flat().flatMap((o) => o.items.map((it) => it.food_id)))];
  const { data: optFoods } = optIds.length ? await supabase.from("foods").select("*").in("id", optIds) : { data: [] };
  const foodOf = new Map(((optFoods ?? []) as Food[]).map((f) => [f.id, f]));
  const kj = showsKj(country);
  const style = plan.style as Style;
  const dayTypes: PdfDayType[] = days.map((d) => {
    const targets: PdfDayType["targets"] = [];
    if (d.kcal) targets.push({ label: kj ? `Energy · ${n(d.kcal * 4.184)} kJ` : "Energy", value: `${n(d.kcal)} kcal` });
    if (d.protein_g) targets.push({ label: "Protein", value: `${d.protein_g} g` });
    if (d.carbs_g) targets.push({ label: "Carbs", value: `${d.carbs_g} g` });
    if (d.fat_g) targets.push({ label: "Fat", value: `${d.fat_g} g` });
    if (d.fibre_g) targets.push({ label: "Fibre", value: `${d.fibre_g} g` });
    // Water and sodium are only ever set by Adam; shown as he set them.
    if (d.water_ml) targets.push({ label: "Water", value: `${(d.water_ml / 1000).toLocaleString("en-GB")} L` });
    if (d.sodium_mg) targets.push({ label: "Sodium", value: `${n(d.sodium_mg)} mg` });
    const portions = PORTIONS.filter((p) => d[p.key]).map((p) => ({ label: `${p.label} of ${p.what}`, value: String(Number(d[p.key])) }));
    return {
      name: dayTypeLabel(d),
      days: d.weekdays?.length ? daysText(d.weekdays) : "Any day",
      targets: targets.slice(0, 6),
      portions,
      notes: clientNote(d.notes),
      meals: [...(d.plan_meals ?? [])]
        .sort((a, b) => a.position - b.position)
        .filter((m) => m.plan_meal_items?.length)
        .flatMap((m) => {
          const row = (f: Food, grams: number) => ({ food: f.brand ? `${f.name} (${f.brand})` : f.name, amount: unitsText(f, grams) || `${grams} g`, kcal: forGrams(f, grams).kcal, cooked: [gramsNote(f, grams), cookedText(f, grams)].filter(Boolean).join(" · ") || undefined });
          const items = [...m.plan_meal_items]
            .sort((a, b) => a.position - b.position)
            .filter((it) => it.food)
            .map((it) => row(it.food!, Number(it.grams)));
          const opts = options.get(m.id) ?? [];
          const first = { name: opts.length ? `${m.name} · option 1` : m.name, notes: clientNote(m.notes), items, kcal: items.reduce((a, x) => a + x.kcal, 0) };
          return [
            first,
            ...opts.map((o, k) => {
              const its = o.items.filter((it) => foodOf.has(it.food_id)).map((it) => row(foodOf.get(it.food_id)!, it.grams));
              return { name: `${m.name} · option ${k + 2}: ${o.name}`, notes: clientNote(o.notes), items: its, kcal: its.reduce((a, x) => a + x.kcal, 0) };
            }),
          ];
        }),
    };
  });
  return { nutrition: { style: STYLES[style]?.label ?? "Your plan", notes: clientNote(plan.notes), dayTypes }, days };
}

async function loadCardio(supabase: SupabaseClient, clientId: string): Promise<{ cardio: PdfCardio; sessions: CardioSession[] } | null> {
  const [{ data: plan }, { data: rows }] = await Promise.all([
    supabase.from("cardio_plans").select("*").eq("client_id", clientId).maybeSingle<CardioPlan>(),
    supabase.from("cardio_sessions").select("*").eq("client_id", clientId).order("day", { nullsFirst: false }).order("position"),
  ]);
  const sessions = (rows ?? []) as CardioSession[];
  if (!plan && !sessions.length) return null;
  return {
    sessions,
    cardio: {
      weeklyMinutes: plan?.weekly_minutes || null,
      dailySteps: plan?.daily_steps || null,
      sessions: sessions.map((s) => ({
        day: s.day ? DAY_NAMES[s.day - 1] : "Any",
        kind: s.kind,
        detail: [`${sessionMinutes(s)} min`, intensityText(s)].filter(Boolean).join(" · "),
        timing: s.timing,
        notes: s.notes,
      })),
    },
  };
}

export type PdfRequest = {
  kind: PdfKind;
  theme: PdfTheme;
  clientId: string;
  asCoach: boolean;
  workoutId?: string | null;
  programmeId?: string | null;
  /** kind "week": the first date (today if left out) and the meal options they picked. */
  from?: string | null;
  picks?: string | null;
  /** The coach's own plan, which counts as an active client's (the same as requireClientView). */
  own?: boolean;
  /** Leave workouts out (a trial client who still has to confirm their GP check). */
  hideTraining?: boolean;
};

/** Everything the PDF needs, or null when there's nothing to print. */
export async function loadPdfData(supabase: SupabaseClient, req: PdfRequest): Promise<Omit<PdfData, "brand"> | null> {
  const { data: who } = await supabase.from("profiles").select("id, status, full_name, country, time_zone").eq("id", req.clientId).maybeSingle();
  if (!who) return null;
  const madeOn = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  const base = { kind: req.kind, theme: req.theme, clientName: who.full_name || "Your plan", madeOn };

  if (req.kind === "week") {
    const from = req.from ?? todayIn(who.time_zone);
    const plan = await loadWeekPlan(supabase, { id: who.id, status: req.own ? "active" : who.status }, from);
    if (!plan) return null;
    const view = weekView(plan.days, plan.types, plan.foods, unpackPicks(req.picks), showsKj(who.country));
    return { ...base, foodWeek: { range: weekRange(from), notes: plan.notes, portions: plan.style === "portions", ...view } };
  }

  if (req.kind === "workout") {
    if (!req.workoutId) return null;
    const { data: w } = await supabase.from("workouts").select("id, name, notes, weekdays, position, client_id, programme:programmes(name)").eq("id", req.workoutId).maybeSingle();
    if (!w || w.client_id !== req.clientId) return null;
    const [workout] = await loadWorkouts(supabase, [w as unknown as WorkoutRow]);
    const progName = (w.programme as unknown as { name: string } | null)?.name ?? "Workout";
    return { ...base, workout, programme: { name: progName, notes: null, workouts: [] } };
  }

  const prog = await pickProgramme(supabase, req.clientId, req.asCoach, req.programmeId);
  if (req.kind === "programme") {
    if (!prog) return null;
    return { ...base, programme: (await loadProgramme(supabase, prog)).programme };
  }

  const [p, nut, car, { data: settings }] = await Promise.all([
    prog && !req.hideTraining ? loadProgramme(supabase, prog) : Promise.resolve(null),
    loadNutrition(supabase, req.clientId, req.asCoach, who.country),
    loadCardio(supabase, req.clientId),
    supabase.from("client_settings").select("*").eq("client_id", req.clientId).maybeSingle(),
  ]);
  const habits: string[] = Array.isArray(settings?.habits) ? settings.habits : [];
  const supplements = readSupplements(settings).map((x) => ({ name: x.name, detail: supplementDetail(x), notes: x.notes }));
  if (!p && !nut && !car && !habits.length && !supplements.length) return null;
  const week = DAY_NAMES.map((day, i) => {
    const d = i + 1;
    const training = (p?.rows ?? []).filter((w) => workoutDays(w).includes(d)).map((w) => w.name);
    const cardio = (car?.sessions ?? []).filter((s) => s.day === d).map((s) => `${s.kind}, ${sessionMinutes(s)} min`);
    const food = (nut?.days ?? []).find((t) => t.weekdays?.includes(d))?.name ?? (nut?.days.length === 1 ? nut.days[0].name : null);
    return { day, training: training.length ? training.join(", ") : null, cardio: cardio.length ? cardio.join(", ") : null, food };
  });
  const anyTrainingDays = (p?.rows ?? []).some((w) => workoutDays(w).length);
  return {
    ...base,
    programme: p?.programme ?? null,
    nutrition: nut?.nutrition ?? null,
    cardio: car?.cardio ?? null,
    week,
    weekNote: p && !anyTrainingDays ? "Your sessions don't have set days, so fit them in on whichever days suit you." : null,
    habits,
    supplements,
    checkinDay: settings?.checkin_day ? FULL_DAYS[settings.checkin_day - 1] : null,
  };
}
