import { readSupplements } from "@/lib/supplements";
import type { requireProfile, Profile } from "@/lib/auth";
import { addDays, isoWeekday, pickDayType, sum, todayIn, type DayType } from "@/lib/nutrition";
import { dateIn, workoutDays } from "@/lib/training";
import { readAthlete, sportOn } from "@/lib/athlete";
import { weekOf } from "@/lib/cardio";
import { readHabits, type HomeChoices, type WeighIns, type WeightUnit } from "@/lib/home";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

/** Everything the client Home page shows, in one round of queries. */
export async function loadHome(supabase: Supa, profile: Profile) {
  const id = profile.id;
  const today = todayIn(profile.time_zone);
  const week = weekOf(today);
  const from14 = addDays(today, -13);
  const firstDay = week.start < from14 ? week.start : from14;

  const [
    { data: settings },
    { data: prefs },
    { data: intake },
    { data: weights },
    { data: habitLogs },
    { data: plan },
    { data: foodLogs },
    { data: nday },
    { data: prog },
    { data: wlogs },
    { data: cardio },
    { data: steps },
    { data: lastCheckin },
    { data: weekFood },
  ] = await Promise.all([
    supabase.from("client_settings").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("home_prefs").select("cards, weight_unit").eq("client_id", id).maybeSingle(),
    supabase.from("client_intake").select("goal, goal_date, competes, federation, division").eq("client_id", id).maybeSingle(),
    supabase.from("weight_logs").select("log_date, weight_kg").eq("client_id", id).gte("log_date", firstDay).lte("log_date", today).order("log_date"),
    supabase.from("habit_logs").select("habit_id, value").eq("client_id", id).eq("log_date", today),
    supabase.from("nutrition_plans").select("id, style, created_at").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("food_logs").select("meal, kcal, protein_g, carbs_g, fat_g").eq("client_id", id).eq("log_date", today),
    supabase.from("nutrition_days").select("day_type_id, water_ml, portions").eq("client_id", id).eq("log_date", today).maybeSingle(),
    supabase.from("programmes").select("id, workouts(id, name, position, weekdays, workout_exercises(count))").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("workout_logs").select("workout_id, started_at, finished_at").eq("client_id", id).gte("started_at", `${addDays(week.start, -1)}T00:00:00Z`).order("started_at"),
    supabase.from("cardio_plans").select("daily_steps").eq("client_id", id).maybeSingle(),
    supabase.from("step_logs").select("steps").eq("client_id", id).eq("log_date", today).maybeSingle(),
    supabase.from("checkins").select("created_at, replied_at").eq("client_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("food_logs").select("log_date").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end).limit(500),
  ]);

  // Nutrition: today's day type, with its meals for meal plan clients.
  const { data: dayRows } = plan
    ? await supabase.from("day_types").select("*, plan_meals(name, position)").eq("plan_id", plan.id).order("position")
    : { data: null };
  const dayTypes = ((dayRows ?? []) as unknown as (DayType & { plan_meals: { name: string; position: number }[] })[]).map((d) => ({ ...d, weekdays: d.weekdays ?? [] }));
  const dt = pickDayType(dayTypes, today, nday?.day_type_id, (plan?.created_at as string | undefined)?.slice(0, 10) ?? null);
  const eaten = sum((foodLogs ?? []).map((l) => ({ kcal: Number(l.kcal), protein_g: Number(l.protein_g), carbs_g: Number(l.carbs_g), fat_g: Number(l.fat_g) })));
  const loggedMeals = new Set((foodLogs ?? []).map((l) => l.meal));
  const meals = dt ? [...dt.plan_meals].sort((a, b) => a.position - b.position).map((m) => ({ name: m.name, done: loggedMeals.has(m.name) })) : [];

  // Training: today's set workout, and whether it's been done today.
  type W = { id: string; name: string; position: number; weekdays: number[] | null; workout_exercises: { count: number }[] };
  const workouts = ((prog?.workouts as W[] | undefined) ?? []).sort((a, b) => a.position - b.position);
  const todayN = isoWeekday(today);
  // Athletes (0099): a match or club night isn't a rest day.
  const sport = sportOn(readAthlete(settings?.athlete), todayN);
  const hasDays = workouts.some((w) => workoutDays(w).length);
  const todays = workouts.find((w) => workoutDays(w).includes(todayN)) ?? null;
  const loggedDates = (wlogs ?? []).filter((l) => l.finished_at).map((l) => ({ id: l.workout_id as string | null, date: dateIn(l.started_at, profile.time_zone) }));
  const doneToday = !!todays && loggedDates.some((l) => l.id === todays.id && l.date === today);

  // Check-in: replied in the last 7 days, sent this week, or when it's due.
  const lastDate = lastCheckin ? dateIn(lastCheckin.created_at, profile.time_zone) : null;
  const checkinDay = (settings?.checkin_day as number | null) ?? null;
  // Every two weeks (0095): a check-in last week still counts, so it isn't due again until the week after.
  const every = settings?.checkin_weeks === 2 ? 2 : 1;
  const checkin =
    lastCheckin?.replied_at && lastDate && lastDate >= addDays(today, -6 - 7 * (every - 1))
      ? ({ state: "replied" } as const)
      : lastDate && lastDate >= addDays(today, -4 - 7 * (every - 1))
        ? ({ state: "sent" } as const)
        : ({ state: "due" } as const);
  const inDays = checkinDay ? (checkinDay - todayN + 7) % 7 : null;

  // This week: trained, food logged, weighed in.
  const foodDates = new Set((weekFood ?? []).map((r) => r.log_date));
  const trainDates = new Set(loggedDates.map((l) => l.date));
  const weighDates = new Set((weights ?? []).map((r) => r.log_date));
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(week.start, i);
    return [trainDates.has(d), foodDates.has(d), weighDates.has(d)] as [boolean, boolean, boolean];
  });

  const habits = readHabits(settings);
  const values: Record<string, number> = {};
  (habitLogs ?? []).forEach((h) => (values[h.habit_id] = Number(h.value)));

  return {
    today,
    todayIndex: todayN - 1,
    choices: ((prefs?.cards as HomeChoices | null) ?? {}) as HomeChoices,
    weightUnit: ((prefs?.weight_unit as WeightUnit | null) ?? "kg") as WeightUnit,
    weighIns: ((settings?.weigh_ins as WeighIns | null) ?? "daily") as WeighIns,
    weights: (weights ?? []).filter((w) => w.log_date >= from14).map((w) => ({ log_date: w.log_date as string, weight_kg: Number(w.weight_kg) })),
    intake,
    food: {
      style: (plan?.style as "macros" | "plan" | "portions" | undefined) ?? null,
      target: dt,
      eaten,
      meals,
      portions: ((nday?.portions as Record<string, number> | null) ?? {}) as Record<string, number>,
      hasPlan: !!plan,
    },
    water: { ml: Number(nday?.water_ml ?? 0), target: dt?.water_ml ?? ((settings?.water_target_ml as number | null) ?? null) },
    workout: {
      today: todays ? { id: todays.id, name: todays.name, count: todays.workout_exercises?.[0]?.count ?? 0 } : null,
      done: doneToday,
      restDay: hasDays && !todays && !sport,
      sport: todays ? null : sport,
      hasProgramme: workouts.length > 0,
    },
    steps: { today: (steps?.steps as number | null) ?? null, target: (cardio?.daily_steps as number | null) ?? null },
    checkin: { ...checkin, day: checkinDay, inDays },
    week: weekDays,
    habits: { all: habits, pinned: habits.filter((h) => h.pinned), values },
    supplements: readSupplements(settings),
  };
}
