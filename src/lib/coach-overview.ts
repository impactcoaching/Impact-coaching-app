import type { requireProfile, Profile } from "@/lib/auth";
import { loadHome } from "@/lib/home-server";
import { addDays, isoWeekday, pickDayType, type DayType } from "@/lib/nutrition";
import { dateIn, workoutDays } from "@/lib/training";
import { countedMinutes, isCardio, weekOf, WEEKDAYS } from "@/lib/cardio";
import { average, habitOnTrack } from "@/lib/home";
import { streak } from "@/lib/self-guided";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

export type TrainRow = {
  date: string;
  name: string;
  /** Finished log for this slot, if any */
  log: { id: string; mins: number | null; sets: number; videos: number; isNew: boolean; at: string } | null;
  /** A planned session (false = an extra one they did that wasn't on the plan for that day) */
  planned: boolean;
  workoutId: string | null;
};
export type CardioRow = { date: string | null; name: string; sub: string; done: boolean };

const mins = (a: string, b: string | null) => (b ? Math.max(1, Math.round((+new Date(b) - +new Date(a)) / 60000)) : null);

/** Everything the coach's client Overview shows: the client's Home, plus this week from Adam's side. */
export async function loadOverview(supabase: Supa, profile: Profile) {
  const id = profile.id;
  const tz = profile.time_zone;
  const h = await loadHome(supabase, profile);
  const today = h.today;
  const week = weekOf(today);
  const from28 = addDays(today, -27);

  const [{ data: prog }, { data: wlogs }, { data: lastLog }, { data: cplan }, { data: csessions }, cardio, { data: steps }, { data: food }, { data: ndays }, { data: plan }, { data: weighs }] =
    await Promise.all([
      supabase.from("programmes").select("id, workouts(id, name, position, weekdays)").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase
        .from("workout_logs")
        .select("id, workout_id, workout_name, started_at, finished_at, coach_seen_at, set_logs(set_kind, video_path)")
        .eq("client_id", id)
        .gte("started_at", `${addDays(week.start, -1)}T00:00:00Z`)
        .order("started_at"),
      supabase.from("workout_logs").select("workout_name, started_at").eq("client_id", id).not("finished_at", "is", null).order("started_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("cardio_plans").select("weekly_minutes, daily_steps, extra_counts").eq("client_id", id).maybeSingle(),
      supabase.from("cardio_sessions").select("id, day, kind, minutes").eq("client_id", id).order("position"),
      // class_type comes with 0051_gym_classes.sql; read without it until it's run.
      supabase
        .from("cardio_logs")
        .select("session_id, log_date, kind, minutes, effort, class_type")
        .eq("client_id", id)
        .gte("log_date", week.start)
        .lte("log_date", week.end)
        .order("log_date")
        .then(async (r) =>
          r.error
            ? (await supabase.from("cardio_logs").select("session_id, log_date, kind, minutes, effort").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end).order("log_date")).data ?? []
            : r.data ?? [],
        ),
      supabase.from("step_logs").select("log_date, steps").eq("client_id", id).gte("log_date", week.start).lte("log_date", today),
      supabase.from("food_logs").select("log_date, kcal").eq("client_id", id).gte("log_date", from28).lte("log_date", today).limit(3000),
      supabase.from("nutrition_days").select("log_date, day_type_id").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
      supabase.from("nutrition_plans").select("id, created_at").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("weight_logs").select("log_date").eq("client_id", id).gte("log_date", from28).lte("log_date", today),
    ]);

  // ---- Training this week: planned sessions, ticked off by the logs, plus any extras.
  type W = { id: string; name: string; position: number; weekdays: number[] | null };
  const workouts = ((prog?.workouts as W[] | undefined) ?? []).sort((a, b) => a.position - b.position);
  const slots = workouts.flatMap((w) => workoutDays(w).map((d) => ({ date: week.dates[d - 1], w })));
  slots.sort((a, b) => a.date.localeCompare(b.date) || a.w.position - b.w.position);
  const logs = (wlogs ?? [])
    .filter((l) => l.finished_at)
    .map((l) => {
      const sets = (l.set_logs ?? []) as { set_kind: string; video_path: string | null }[];
      return {
        id: l.id as string,
        workoutId: l.workout_id as string | null,
        name: l.workout_name as string,
        date: dateIn(l.started_at, tz),
        at: l.started_at as string,
        mins: mins(l.started_at, l.finished_at),
        sets: sets.filter((s) => s.set_kind === "work").length,
        videos: sets.filter((s) => s.video_path).length,
        isNew: !l.coach_seen_at,
      };
    })
    .filter((l) => l.date >= week.start && l.date <= week.end);
  const used = new Set<string>();
  const rows: TrainRow[] = slots.map((s) => {
    // Same day first, else the first unmatched log of that workout this week (sessions get moved about).
    const pick = logs.find((l) => !used.has(l.id) && l.workoutId === s.w.id && l.date === s.date) ?? logs.find((l) => !used.has(l.id) && l.workoutId === s.w.id);
    if (pick) used.add(pick.id);
    return { date: pick?.date ?? s.date, name: s.w.name, planned: true, workoutId: s.w.id, log: pick ? { id: pick.id, mins: pick.mins, sets: pick.sets, videos: pick.videos, isNew: pick.isNew, at: pick.at } : null };
  });
  for (const l of logs.filter((l) => !used.has(l.id)))
    rows.push({ date: l.date, name: l.name, planned: false, workoutId: l.workoutId, log: { id: l.id, mins: l.mins, sets: l.sets, videos: l.videos, isNew: l.isNew, at: l.at } });
  rows.sort((a, b) => a.date.localeCompare(b.date));

  // ---- Food: kcal each day this week against that day's target.
  const { data: dayRows } = plan ? await supabase.from("day_types").select("*").eq("plan_id", plan.id).order("position") : { data: null };
  const dayTypes = ((dayRows ?? []) as unknown as DayType[]).map((d) => ({ ...d, weekdays: d.weekdays ?? [] }));
  const chosen = new Map((ndays ?? []).map((n) => [n.log_date as string, n.day_type_id as string | null]));
  const kcalBy = new Map<string, number>();
  for (const f of food ?? []) kcalBy.set(f.log_date as string, (kcalBy.get(f.log_date as string) ?? 0) + Number(f.kcal));
  const planStart = (plan?.created_at as string | undefined)?.slice(0, 10) ?? null;
  const foodWeek = week.dates.map((d) => ({
    date: d,
    kcal: kcalBy.has(d) ? kcalBy.get(d)! : null,
    target: dayTypes.length ? (pickDayType(dayTypes, d, chosen.get(d), planStart)?.kcal ?? null) : null,
  }));
  const pastLogged = foodWeek.filter((d) => d.date < today && d.kcal != null);
  const foodDaysSoFar = foodWeek.filter((d) => d.date <= today);

  // ---- Cardio and classes this week.
  type CL = { session_id: string | null; log_date: string; kind: string; minutes: number; effort: number | null; class_type?: string | null };
  const clogs = cardio as CL[];
  const doneSessions = new Set(clogs.map((l) => l.session_id).filter(Boolean));
  const cardioRows: CardioRow[] = [
    ...clogs.map((l) => ({
      date: l.log_date,
      name: l.kind,
      sub: [l.class_type ? "Class" : null, `${l.minutes} min`, l.class_type && !isCardio(l) ? `${l.class_type}, not counted as cardio` : null, l.effort ? `effort ${l.effort}` : null]
        .filter(Boolean)
        .join(" · "),
      done: true,
    })),
    ...(csessions ?? [])
      .filter((s) => !doneSessions.has(s.id))
      .map((s) => ({ date: s.day ? week.dates[s.day - 1] : null, name: s.kind as string, sub: `${s.minutes} min planned${s.day ? "" : " · any day"}`, done: false })),
  ].sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  const stepVals = (steps ?? []).map((s) => Number(s.steps));

  // ---- Weight: this 7 day average against the 7 before.
  const avgFor = (end: string) => average(h.weights.filter((w) => w.log_date > addDays(end, -7) && w.log_date <= end).map((w) => w.weight_kg));

  return {
    home: h,
    today,
    weekStart: week.start,
    weight: { now: avgFor(today), prev: avgFor(addDays(today, -7)) },
    training: {
      rows,
      planned: slots.length,
      done: rows.filter((r) => r.log).length,
      hasDays: slots.length > 0,
      newLogs: logs.filter((l) => l.isNew).length,
      last: lastLog ? { name: lastLog.workout_name as string, at: lastLog.started_at as string } : null,
    },
    food: {
      week: foodWeek,
      daysLogged: foodDaysSoFar.filter((d) => d.kcal != null).length,
      daysSoFar: foodDaysSoFar.length,
      avgKcal: average(pastLogged.map((d) => d.kcal!)),
    },
    cardio: {
      rows: cardioRows,
      minutes: countedMinutes(clogs.map((l) => ({ minutes: l.minutes, session_id: l.session_id, class_type: l.class_type ?? null })), !!cplan?.extra_counts),
      target: (cplan?.weekly_minutes as number | null) ?? null,
      stepsToday: h.steps.today,
      stepsTarget: h.steps.target,
      stepsAvg: average(stepVals),
    },
    habits: h.habits.all.map((x) => ({ habit: x, value: h.habits.values[x.id] ?? 0, done: habitOnTrack(x, h.habits.values[x.id] ?? 0) })),
    streaks: {
      weigh: streak((weighs ?? []).map((w) => w.log_date as string), today),
      food: streak([...kcalBy.keys()], today),
    },
  };
}

export const dayShort = (date: string) => WEEKDAYS[isoWeekday(date) - 1];
