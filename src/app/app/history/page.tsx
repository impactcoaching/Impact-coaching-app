import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { DEFAULT_MEALS, PORTIONS, addDays, dayLabel, energyText, isDate, pickDayType, showsKj, sum, todayIn, type DayType } from "@/lib/nutrition";
import { weekOf, type CardioLog } from "@/lib/cardio";
import { classTypeLabel } from "@/lib/classes";
import { dateIn, partsText } from "@/lib/training";
import { average, habitOnTrack, readHabits, weightText, type WeightUnit } from "@/lib/home";
import { loadWorkoutLogs, type LoggedSet } from "@/lib/workout-logs-server";
import { getBrand } from "@/lib/brand-server";
import { DayLogEdit } from "@/components/history/DayLogEdit";
import { HabitsToday } from "@/components/home/HabitsToday";

type FoodRow = { log_date: string; meal: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; eating_out: boolean };
type DayRow = DayType & { plan_meals: { name: string; position: number }[] };

const fmt = (n: number) => Math.round(Number(n)).toLocaleString("en-GB");
const litres = (ml: number) => (Math.round(ml / 100) / 10).toLocaleString("en-GB");
const setText = (s: LoggedSet) => {
  const extra = partsText(s.intensifier_parts);
  return `${s.weight_kg != null ? Number(s.weight_kg) : "BW"}×${s.reps ?? "–"}${extra ? ` (⚡ ${extra})` : s.intensifier_done ? "+" : ""}`;
};

/** Everything a client logged, a day at a time: weight, steps, water, habits, food, workouts, cardio and classes.
 *  Weight, steps and habits can be added or changed for any past day here; food and water on the Food page. */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const sp = await searchParams;
  const { supabase, user, profile, readOnly } = await requireClientView();
  const id = user.id;
  const tz = profile.time_zone ?? null;
  const kj = showsKj(profile.country);
  const today = todayIn(tz);
  const day = isDate(sp.d) && sp.d <= today ? sp.d : today;
  const week = weekOf(day);

  const [{ data: food }, { data: ndays }, { data: plan }, wlogs, { data: cardioRows }, { data: steps }, { data: cplan }, { data: weights }, { data: habitLogs }, { data: settings }, { data: prefs }, { data: checkins }] =
    await Promise.all([
      supabase.from("food_logs").select("log_date, meal, kcal, protein_g, carbs_g, fat_g, eating_out").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end).limit(2000),
      supabase.from("nutrition_days").select("log_date, day_type_id, water_ml, portions").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
      supabase.from("nutrition_plans").select("id, style, created_at").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      // A day either side in UTC, then trimmed to their own days.
      loadWorkoutLogs(supabase, id, { from: `${addDays(week.start, -1)}T00:00:00Z`, to: `${addDays(week.end, 2)}T00:00:00Z`, limit: 60 }),
      supabase.from("cardio_logs").select("*").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end).order("created_at"),
      supabase.from("step_logs").select("log_date, steps").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
      supabase.from("cardio_plans").select("daily_steps").eq("client_id", id).maybeSingle(),
      supabase.from("weight_logs").select("log_date, weight_kg").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
      supabase.from("habit_logs").select("habit_id, value").eq("client_id", id).eq("log_date", day),
      supabase.from("client_settings").select("*").eq("client_id", id).maybeSingle(),
      supabase.from("home_prefs").select("weight_unit").eq("client_id", id).maybeSingle(),
      supabase.from("checkins").select("id, created_at").eq("client_id", id).gte("created_at", `${addDays(week.start, -1)}T00:00:00Z`).lt("created_at", `${addDays(week.end, 2)}T00:00:00Z`),
    ]);

  const { data: dayRows } = plan ? await supabase.from("day_types").select("*, plan_meals(name, position)").eq("plan_id", plan.id).order("position") : { data: null };
  const dayTypes = ((dayRows ?? []) as unknown as DayRow[]).map((d) => ({ ...d, weekdays: d.weekdays ?? [] }));
  const planStart = (plan?.created_at as string | undefined)?.slice(0, 10) ?? null;
  const unit = ((prefs?.weight_unit as WeightUnit | null) ?? "kg") as WeightUnit;
  const foods = ((food ?? []) as FoodRow[]).map((f) => ({ ...f, kcal: Number(f.kcal), protein_g: Number(f.protein_g), carbs_g: Number(f.carbs_g), fat_g: Number(f.fat_g) }));
  const logs = wlogs.filter((l) => l.finished_at && week.dates.includes(dateIn(l.started_at, tz)));
  const cardio = (cardioRows ?? []) as CardioLog[];
  const stepTarget = (cplan?.daily_steps as number | null | undefined) ?? null;
  const waterTarget = (d: string) => {
    const nd = (ndays ?? []).find((n) => n.log_date === d);
    const t = dayTypes.length ? (pickDayType(dayTypes, d, nd?.day_type_id as string | null, planStart) as DayRow | null) : null;
    return t?.water_ml ?? ((settings?.water_target_ml as number | null) ?? null);
  };

  // ---- The week strip and this week's averages
  const strip = week.dates.map((d) => ({
    date: d,
    kcal: foods.some((f) => f.log_date === d) ? sum(foods.filter((f) => f.log_date === d)).kcal : null,
    done: logs.filter((l) => dateIn(l.started_at, tz) === d).length + cardio.filter((l) => l.log_date === d).length,
  }));
  const wAvg = average((weights ?? []).map((w) => Number(w.weight_kg)));
  const sAvg = average((steps ?? []).map((s) => Number(s.steps)).filter((n) => n > 0));
  const waterAvg = average((ndays ?? []).map((n) => Number(n.water_ml ?? 0)).filter((n) => n > 0));

  // ---- The chosen day
  const eaten = foods.filter((f) => f.log_date === day);
  const total = sum(eaten);
  const nd = (ndays ?? []).find((n) => n.log_date === day);
  const target = dayTypes.length ? (pickDayType(dayTypes, day, nd?.day_type_id as string | null, planStart) as DayRow | null) : null;
  const order = [...(target?.plan_meals ?? [])].sort((a, b) => a.position - b.position).map((m) => m.name);
  const rank = (m: string) => (order.includes(m) ? order.indexOf(m) : DEFAULT_MEALS.includes(m) ? 100 + DEFAULT_MEALS.indexOf(m) : 200);
  const mealNames = [...new Set(eaten.map((f) => f.meal))].sort((a, b) => rank(a) - rank(b));
  const portions = (nd?.portions as Record<string, number> | null) ?? {};
  const portionsPlan = plan?.style === "portions" && target;
  const water = Number(nd?.water_ml ?? 0);
  const wTarget = waterTarget(day);
  const weight = (weights ?? []).find((w) => w.log_date === day);
  const daySteps = (steps ?? []).find((s) => s.log_date === day)?.steps as number | undefined;
  const habits = readHabits(settings);
  const hv = new Map((habitLogs ?? []).map((h) => [h.habit_id as string, Number(h.value)]));
  const habitsDone = habits.filter((h) => habitOnTrack(h, hv.get(h.id) ?? 0));
  const dayLogs = logs.filter((l) => dateIn(l.started_at, tz) === day).sort((a, b) => a.started_at.localeCompare(b.started_at));
  const dayCardio = cardio.filter((l) => l.log_date === day);
  const dayCheckin = (checkins ?? []).some((c) => dateIn(c.created_at as string, tz) === day);

  const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  const dnum = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDate();
  const range = `${dnum(week.start)} ${new Date(`${week.start}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })} to ${dnum(week.end)} ${new Date(`${week.end}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}`;
  const nextWeek = addDays(day, 7) <= today ? addDays(day, 7) : week.end < today ? today : null;
  const base = "/app/history";
  const g = (n: number) => `${Math.round(n)}`;

  return (
    <>
      <span className="eyebrow">History</span>
      <h1>
        History<span>{dayLabel(day, today)}</span>
      </h1>

      <div className="card" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <Link href={`${base}?d=${addDays(day, -7)}`} className="small">
            ‹ Week before
          </Link>
          <span className="small muted">{range}</span>
          {nextWeek ? (
            <Link href={`${base}?d=${nextWeek}`} className="small">
              Week after ›
            </Link>
          ) : (
            <span className="small muted">This week</span>
          )}
        </div>
        <nav className="week-plan diary-week" aria-label="Pick a day">
          {strip.map((s) =>
            s.date > today ? (
              <div key={s.date}>
                <b>{short(s.date)}</b>
                <span>{dnum(s.date)}</span>
              </div>
            ) : (
              <Link
                key={s.date}
                href={`${base}?d=${s.date}`}
                className={[s.date === today ? "today" : "", s.date === day ? "sel" : "", s.kcal != null || s.done ? "on" : ""].filter(Boolean).join(" ") || undefined}
                aria-current={s.date === day ? "date" : undefined}
              >
                <b>{short(s.date)}</b>
                <span>{dnum(s.date)}</span>
                <span className="num">{s.kcal != null ? fmt(s.kcal) : "–"}</span>
                <span className="wp-tick">{"●".repeat(Math.min(3, s.done)) || " "}</span>
              </Link>
            ),
          )}
        </nav>
        <span className="muted small">kcal logged each day · ● a workout, cardio or class</span>
      </div>

      <div className="card" style={{ gap: 8 }}>
        <span className="eyebrow">{week.end >= today ? "This week" : "That week"}</span>
        <div className="hist-stats">
          <div>
            <b className="num">{wAvg != null ? weightText(wAvg, unit).replace(/ kg$/, "") : "–"}</b>
            <span>{unit === "st" ? "average" : "kg average"}</span>
          </div>
          <div>
            <b className="num">{sAvg != null ? (sAvg >= 10000 ? `${(Math.round(sAvg / 100) / 10).toLocaleString("en-GB")}k` : fmt(sAvg)) : "–"}</b>
            <span>steps a day</span>
          </div>
          <div>
            <b className="num">{waterAvg != null ? litres(waterAvg) : "–"}</b>
            <span>L water a day</span>
          </div>
          <div>
            <b className="num">{logs.length}</b>
            <span>workout{logs.length === 1 ? "" : "s"}</span>
          </div>
        </div>
      </div>

      <h2 style={{ margin: "4px 0 -4px" }}>{dayLabel(day, today)}</h2>

      <div className="card" style={{ gap: 2 }}>
        <DayLogEdit
          key={day}
          date={day}
          label={day === today || day === addDays(today, -1) ? dayLabel(day, today).toLowerCase() : dayLabel(day, today)}
          weightKg={weight ? Number(weight.weight_kg) : null}
          steps={daySteps ?? null}
          stepTarget={stepTarget}
          unit={unit}
          readOnly={readOnly}
        />
        <div className="hist-row">
          <b>Water</b>
          <span>
            {water ? `${litres(water)} L` : "Not logged"}
            {wTarget ? ` of ${litres(wTarget)} L` : ""}
            {readOnly ? null : (
              <Link href={`/app/food?d=${day}`} className="link small hist-edit">
                {water ? "Change" : "Add"}
              </Link>
            )}
          </span>
        </div>
        {habits.length && readOnly ? (
          <div className="hist-row">
            <b>Habits</b>
            <span>
              {habitsDone.length} of {habits.length}
              {habitsDone.length ? ` · ${habitsDone.map((h) => `${h.text} ✓`).join(" · ")}` : ""}
            </span>
          </div>
        ) : null}
      </div>

      {habits.length && !readOnly ? (
        <HabitsToday key={day} date={day} habits={habits} values={Object.fromEntries(hv)} total={habits.length} readOnly={false} title={day === today ? "Today's habits" : "Habits that day"} />
      ) : null}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>Food</h2>
          <span className="small muted">
            {target ? target.name : ""}
            {eaten.some((f) => f.eating_out) ? " · ate out" : ""}
          </span>
        </div>
        {!eaten.length && !(portionsPlan && Object.values(portions).some(Boolean)) ? (
          <p className="muted" style={{ margin: 0 }}>
            Nothing logged.
          </p>
        ) : (
          <>
            {portionsPlan ? (
              <div className="ov-meals">
                {PORTIONS.map((p) => (
                  <span key={p.key} style={{ paddingLeft: 9 }}>
                    {p.icon} {portions[p.key] ?? 0} of {Number(target[p.key] ?? 0)} {p.key}
                  </span>
                ))}
              </div>
            ) : null}
            {eaten.length
              ? (
                  [
                    ["Energy", total.kcal, target?.kcal, kj ? energyText(total.kcal, true) : `${fmt(total.kcal)} kcal`],
                    ["Protein", total.protein_g, target?.protein_g, `${g(total.protein_g)} g`],
                    ["Carbs", total.carbs_g, target?.carbs_g, `${g(total.carbs_g)} g`],
                    ["Fat", total.fat_g, target?.fat_g, `${g(total.fat_g)} g`],
                  ] as const
                ).map(([n, v, t, text]) => (
                  <div key={n} className="mbar">
                    <div className="mbar-top small">
                      <b>{n}</b>
                      <span className="muted num">
                        {text}
                        {t ? ` of ${n === "Energy" ? `${fmt(t)} kcal` : `${t} g`}` : ""}
                      </span>
                    </div>
                    {t ? (
                      <div className={`mbar-track${v > t * 1.05 ? " over" : ""}`} style={{ height: 6 }}>
                        <i style={{ width: `${Math.min(100, (v / t) * 100)}%` }} />
                      </div>
                    ) : null}
                  </div>
                ))
              : null}
            {mealNames.length ? <span className="small muted">{mealNames.join(" · ")}</span> : null}
          </>
        )}
        <Link href={`/app/food?d=${day}`} className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
          See or change this day&apos;s food ›
        </Link>
      </div>

      <div className="card">
        <h2>Training</h2>
        {dayLogs.length ? (
          dayLogs.map((l) => {
            const byEx = new Map<string, LoggedSet[]>();
            [...l.set_logs]
              .filter((s) => s.set_kind === "work")
              .sort((a, b) => a.set_number - b.set_number)
              .forEach((s) => byEx.set(s.exercise_name, [...(byEx.get(s.exercise_name) ?? []), s]));
            const mins = l.finished_at ? Math.max(1, Math.round((+new Date(l.finished_at) - +new Date(l.started_at)) / 60000)) : null;
            return (
              <div key={l.id} className="stack" style={{ gap: 4 }}>
                <div className="hist-row" style={{ borderTop: 0 }}>
                  <span>
                    <b>{l.workout_name}</b>
                    <span className="muted small">
                      {mins ? ` · ${mins} min` : ""}
                      {l.logged_by && l.logged_by !== id ? ` · with ${COACH_NAME}` : ""}
                    </span>
                  </span>
                  <Link href={`/app/train/log/${l.id}`} className="small">
                    Open ›
                  </Link>
                </div>
                <div className="hist-sets">
                  {[...byEx.entries()].map(([name, sets]) => (
                    <span key={name}>
                      <b>{name}</b> · {sets.map(setText).join(", ")}
                    </span>
                  ))}
                  {!byEx.size ? <span>No sets logged</span> : null}
                </div>
              </div>
            );
          })
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            No workout logged.
          </p>
        )}
        {dayLogs.length ? <span className="muted small">Weight × reps. A + means you did the intensifier.</span> : null}
      </div>

      <div className="card">
        <h2>Cardio and classes</h2>
        {dayCardio.length ? (
          dayCardio.map((l) => (
            <div key={l.id} className="dl-item">
              <span>
                {l.kind}
                {l.class_type ? <span className="muted"> · {classTypeLabel(l.class_type)} class</span> : null}
              </span>
              <span className="m">
                {[`${l.minutes} min`, l.effort ? `effort ${l.effort}/10` : null, l.avg_hr ? `${l.avg_hr} bpm` : null, l.distance_km ? `${Number(l.distance_km)} km` : null].filter(Boolean).join(" · ")}
              </span>
            </div>
          ))
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            None logged.
          </p>
        )}
      </div>

      <Link href="/app/checkin" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>Check-ins</h2>
          {dayCheckin ? <span className="chip pink">Sent this day</span> : null}
        </div>
        <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
          See past check-ins and {COACH_NAME}&apos;s replies ›
        </span>
      </Link>
    </>
  );
}
