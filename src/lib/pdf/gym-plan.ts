// Shapes a programme template into the printed 4-week gym plan (GymPlanPdf.tsx).
// Nothing here belongs to a client: the name, start date and goal are typed when printing and never saved.
import type { SupabaseClient } from "@supabase/supabase-js";
import { exercisesFor } from "@/lib/exercise-scope";
import { intensityText, sessionMinutes, type CardioSession } from "@/lib/cardio";
import { daysPerWeek, resolveExercises, trainingBody, WEEK_NOTES } from "@/lib/templates";
import { daysText, effortText, groupName, intensifierText, repsText, setLabels, type Exercise } from "@/lib/training";
import { blocksFor, RAMP_SETS, rampIndex, WARM_DEFAULTS } from "@/lib/warmups";
import { restText } from "./load";
import type { GymPlanData } from "./GymPlanPdf";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Week 1 to 4 start dates ("5 Jan"), from a YYYY-MM-DD date. */
function weekDates(start: string | null) {
  const d0 = start ? new Date(`${start}T00:00:00Z`) : null;
  if (!d0 || Number.isNaN(d0.getTime())) return [null, null, null, null];
  return [0, 1, 2, 3].map((w) => new Date(d0.getTime() + w * 7 * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
}

export async function loadGymPlan(supabase: SupabaseClient, req: { templateId: string; name: string | null; start: string | null; goal: string | null; measure: string | null }): Promise<Omit<GymPlanData, "brand"> | null> {
  const { data: t } = await supabase.from("templates").select("name, body").eq("id", req.templateId).eq("kind", "training").maybeSingle<{ name: string; body: unknown }>();
  if (!t) return null;
  const library = await exercisesFor<Pick<Exercise, "id" | "name" | "muscle" | "equipment">>(supabase, "id, name, muscle, equipment", null);
  const body = trainingBody(t.body);
  const byId = new Map(library.map((e) => [e.id, e]));
  const workouts = resolveExercises(body, library).workouts.filter((w) => w.exercises.length);
  if (!workouts.length) return null;
  const dates = weekDates(req.start);
  const notes = body.week_notes ?? WEEK_NOTES;

  return {
    planName: t.name,
    personName: req.name,
    startDate: dates[0],
    goal: req.goal,
    measure: req.measure,
    notes: body.notes,
    daysPerWeek: daysPerWeek({ ...body, workouts }),
    weeks: dates.map((date, i) => ({ date, note: notes[i] ?? "" })),
    sessions: workouts.map((w) => {
      const list = w.exercises.map((e) => ({ ...e, name: byId.get(e.exercise_id)!.name, muscle: byId.get(e.exercise_id)!.muscle, equipment: byId.get(e.exercise_id)!.equipment }));
      const blocks = blocksFor(list, WARM_DEFAULTS, w.warmup ?? null, w.cooldown ?? null, w.name);
      // As in the app: the first lift gets build-up sets if the coach set none.
      const ramp = blocks.warm ? rampIndex(list) : -1;
      const labels = setLabels(list);
      return {
        name: w.name,
        days: w.weekdays.length ? daysText(w.weekdays) : null,
        warmup: blocks.warm ? { minutes: blocks.warm.minutes, moves: blocks.warm.steps.flatMap((s) => s.moves) } : null,
        cooldown: blocks.cool ? { minutes: blocks.cool.minutes, moves: blocks.cool.steps.flatMap((s) => s.moves) } : null,
        exercises: list.map((e, i) => {
          let size = 1;
          if (!e.linked_to_previous || i === 0) while (list[i + size]?.linked_to_previous) size++;
          return {
            label: labels[i],
            group: size > 1 ? groupName(size) : null,
            name: e.name,
            sets: e.work_sets,
            reps: repsText(e),
            timed: e.reps_type === "time",
            buildUp: i === ramp ? RAMP_SETS : e.warmup_sets,
            tempo: e.tempo,
            effort: effortText(e) || null,
            rest: e.rest_seconds ? restText(e.rest_seconds) : null,
            intensifier: intensifierText(e.intensifier, e.intensifier_on) || null,
            notes: e.notes,
          };
        }),
      };
    }),
    cardio: body.cardio
      ? {
          weeklyMinutes: body.cardio.weekly_minutes || null,
          dailySteps: body.cardio.daily_steps || null,
          sessions: body.cardio.sessions.map((s) => ({
            day: s.day ? DAY_NAMES[s.day - 1] : "Any day",
            text: [s.kind, `${sessionMinutes(s as unknown as CardioSession)} min`, intensityText(s as unknown as CardioSession), s.timing, s.notes].filter(Boolean).join(" · "),
          })),
        }
      : null,
  };
}
