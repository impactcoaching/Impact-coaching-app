import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { DEFAULT_MEALS, PORTIONS, addDays, amountText, dayLabel, energyText, isDate, pickDayType, showsKj, sum, todayIn, type DayType, type Food } from "@/lib/nutrition";
import { weekOf, type CardioLog } from "@/lib/cardio";
import { classTypeLabel } from "@/lib/classes";
import { dateIn } from "@/lib/training";
import { loadWorkoutLogs, workoutLogExtras } from "@/lib/workout-logs-server";
import { WorkoutLogCard } from "../WorkoutLogCard";
import { DAILY_SCORES, cleanScores } from "@/lib/daily-checkin";
import { loggedMeals, macroTarget } from "@/lib/logged-plan";
import { UseAsPlan, type PanelPlan } from "./UseAsPlan";

type FoodRow = {
  id: string;
  log_date: string;
  meal: string;
  food_id: string | null;
  name: string;
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g?: number;
  eating_out: boolean;
  created_at: string;
};
type DayRow = DayType & { plan_meals: { name: string; position: number }[] };

const fmt = (n: number) => Math.round(Number(n)).toLocaleString("en-GB");
const g = (n: number) => `${Math.round(Number(n))}`;

/** A client's day as they logged it: food by meal against the day's targets, workouts set by set, cardio and classes. */
export default async function DiaryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ d?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name, time_zone, country").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";
  const tz = (c.time_zone as string | null) ?? null;
  const kj = showsKj(c.country);
  const today = todayIn(tz);
  const day = isDate(sp.d) && sp.d <= today ? sp.d : today;
  const week = weekOf(day);
  const base = `/coach/clients/${c.id}/diary`;

  const [{ data: food }, { data: ndays }, { data: plan }, wlogs, cardio, { data: steps }, { data: cplan }, { data: dailyRows }, { data: latest }] = await Promise.all([
    supabase
      .from("food_logs")
      .select("id, log_date, meal, food_id, name, grams, kcal, protein_g, carbs_g, fat_g, fibre_g, eating_out, created_at")
      .eq("client_id", id)
      .gte("log_date", week.start)
      .lte("log_date", week.end)
      .order("created_at")
      .limit(2000),
    supabase.from("nutrition_days").select("log_date, day_type_id, water_ml, portions, note").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
    supabase.from("nutrition_plans").select("id, style, created_at").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // A day either side in UTC, then trimmed to the client's own days.
    loadWorkoutLogs(supabase, id, { from: `${addDays(week.start, -1)}T00:00:00Z`, to: `${addDays(week.end, 2)}T00:00:00Z`, limit: 60 }),
    // class_type comes with 0051_gym_classes.sql; read without it until it's run.
    supabase
      .from("cardio_logs")
      .select("*")
      .eq("client_id", id)
      .gte("log_date", week.start)
      .lte("log_date", week.end)
      .order("created_at")
      .then((r) => (r.data ?? []) as CardioLog[]),
    supabase.from("step_logs").select("log_date, steps").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
    supabase.from("cardio_plans").select("daily_steps").eq("client_id", id).maybeSingle(),
    // Daily mini check-ins (0094). Before that SQL: none.
    supabase.from("daily_checkins").select("log_date, scores, note").eq("client_id", id).gte("log_date", week.start).lte("log_date", week.end),
    // The newest plan, which may be a draft: Use as a meal plan can add to it.
    supabase.from("nutrition_plans").select("id, style, is_live").eq("client_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const { data: dayRows } = plan
    ? await supabase.from("day_types").select("*, plan_meals(name, position)").eq("plan_id", plan.id).order("position")
    : { data: null };
  const dayTypes = ((dayRows ?? []) as unknown as DayRow[]).map((d) => ({ ...d, weekdays: d.weekdays ?? [] }));
  const planStart = (plan?.created_at as string | undefined)?.slice(0, 10) ?? null;
  const foods = (food ?? []) as FoodRow[];
  const logs = wlogs.filter((l) => week.dates.includes(dateIn(l.started_at, tz)));

  // ---- The week strip
  const strip = week.dates.map((d) => ({
    date: d,
    kcal: foods.some((f) => f.log_date === d) ? sum(foods.filter((f) => f.log_date === d)).kcal : null,
    workouts: logs.filter((l) => dateIn(l.started_at, tz) === d).length,
    cardio: cardio.filter((l) => l.log_date === d).length,
  }));

  // ---- The chosen day
  const eaten = foods.filter((f) => f.log_date === day);
  // Counted foods (eggs, slices…) show as "2 large eggs (110 g)".
  const eatenIds = [...new Set(eaten.map((f) => f.food_id).filter((x): x is string => !!x))];
  const { data: eatenFoods } = eatenIds.length ? await supabase.from("foods").select("*").in("id", eatenIds) : { data: [] };
  const foodById = new Map(((eatenFoods ?? []) as Food[]).map((f) => [f.id, f]));
  const total = sum(eaten);
  const nd = (ndays ?? []).find((n) => n.log_date === day);
  const target = dayTypes.length ? (pickDayType(dayTypes, day, nd?.day_type_id as string | null, planStart) as DayRow | null) : null;
  const order = [...(target?.plan_meals ?? [])].sort((a, b) => a.position - b.position).map((m) => m.name);
  const rank = (m: string) => {
    const i = order.indexOf(m);
    if (i >= 0) return i;
    const j = DEFAULT_MEALS.indexOf(m);
    return j >= 0 ? 100 + j : 200;
  };
  const meals = new Map<string, FoodRow[]>();
  for (const f of eaten) meals.set(f.meal, [...(meals.get(f.meal) ?? []), f]);
  const mealList = [...meals.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));

  // ---- Use as a meal plan: new drafts take the live plan's days and targets (else the newest draft's)
  const basePlan = plan ?? latest;
  const draft = latest && !latest.is_live ? latest : null;
  const wanted = eaten.length ? [...new Set([basePlan?.id, draft?.id].filter((x): x is string => !!x))] : [];
  const { data: planDays } = wanted.length
    ? await supabase.from("day_types").select("id, plan_id, name, weekdays, week, kcal, protein_g, carbs_g, fat_g, plan_meals(id)").in("plan_id", wanted).eq("client_made", false).order("position")
    : { data: null };
  type PlanDay = Pick<DayType, "name" | "weekdays" | "week" | "kcal" | "protein_g" | "carbs_g" | "fat_g"> & { id: string; plan_id: string; plan_meals: { id: string }[] };
  const panelPlan = (planId: string | null, into: PanelPlan["into"]): PanelPlan => {
    const list = ((planDays ?? []) as unknown as PlanDay[]).filter((d) => d.plan_id === planId).map((d) => ({ ...d, weekdays: d.weekdays ?? [] }));
    return {
      into,
      planId,
      suggested: list.find((d) => d.id === target?.id)?.id ?? list.find((d) => d.name === target?.name)?.id ?? pickDayType(list, day, null, planStart)?.id ?? null,
      days: list.map((d) => ({
        id: d.id,
        name: d.week ? `${d.name} (week ${d.week})` : d.name,
        sub: [d.kcal ? `${fmt(d.kcal)} kcal` : "No targets yet", into === "draft" && d.plan_meals.length ? `${d.plan_meals.length} ${d.plan_meals.length === 1 ? "meal" : "meals"} now` : null].filter(Boolean).join(" · "),
        canMatch: !!macroTarget(d),
      })),
    };
  };
  const fresh = panelPlan((basePlan?.id as string | undefined) ?? null, "new");
  const intoDraft = draft?.style === "plan" ? panelPlan(draft.id as string, "draft") : null;
  const panelPlans = intoDraft?.days.length ? [intoDraft, fresh] : [fresh];
  const forPlan = new Map(loggedMeals(eaten, (fid) => foodById.has(fid)).map((m) => [m.meal, m]));

  const portions = (nd?.portions as Record<string, number> | null) ?? {};
  const portionsPlan = plan?.style === "portions" && target;
  const water = Number(nd?.water_ml ?? 0);

  const dayLogs = logs.filter((l) => dateIn(l.started_at, tz) === day).sort((a, b) => a.started_at.localeCompare(b.started_at));
  const extras = await workoutLogExtras(supabase, id, dayLogs);
  const dayCardio = cardio.filter((l) => l.log_date === day);
  const daySteps = (steps ?? []).find((s) => s.log_date === day)?.steps as number | undefined;
  const stepTarget = (cplan?.daily_steps as number | null | undefined) ?? null;

  const dailyRow = (dailyRows ?? []).find((r) => r.log_date === day);
  const dailyScores = dailyRow ? cleanScores(dailyRow.scores) : {};

  const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  const dnum = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDate();
  const nextWeek = addDays(day, 7) <= today ? addDays(day, 7) : week.end < today ? today : null;

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="diary" self={self} />

      <div className="card" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <Link href={`${base}?d=${addDays(day, -7)}`} className="small">
            ‹ Week before
          </Link>
          <span className="small muted">{first}&apos;s time</span>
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
                className={[s.date === today ? "today" : "", s.date === day ? "sel" : "", s.kcal != null || s.workouts || s.cardio ? "on" : ""].filter(Boolean).join(" ") || undefined}
                aria-current={s.date === day ? "date" : undefined}
              >
                <b>{short(s.date)}</b>
                <span>{dnum(s.date)}</span>
                <span className="num">{s.kcal != null ? fmt(s.kcal) : "–"}</span>
                <span className="wp-tick">{"●".repeat(Math.min(3, s.workouts + s.cardio)) || " "}</span>
              </Link>
            ),
          )}
        </nav>
        <span className="muted small">kcal logged each day · ● a workout, cardio or class</span>
      </div>

      <h2 style={{ margin: "4px 0 -4px" }}>{dayLabel(day, today)}</h2>

      {dailyRow ? (
        <div className="card">
          <h2>Daily check-in</h2>
          <div className="ov-meals">
            {DAILY_SCORES.filter((x) => dailyScores[x.key] != null).map((x) => (
              <span key={x.key} style={{ paddingLeft: 9 }}>
                {x.short} <b className="num">{dailyScores[x.key]}</b>
              </span>
            ))}
          </div>
          {dailyRow.note ? <p className="small" style={{ margin: 0 }}>“{dailyRow.note as string}”</p> : null}
        </div>
      ) : null}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>Food</h2>
          <span className="small muted">
            {target ? target.name : plan ? "" : "No plan yet"}
            {eaten.some((f) => f.eating_out) ? " · ate out" : ""}
          </span>
        </div>
        {eaten.length ? (
          <div className="row">
            <UseAsPlan
              key={day}
              clientId={c.id}
              first={first}
              date={day}
              dateText={dayLabel(day, today)}
              meals={mealList.map(([name, items]) => ({
                name,
                what: items.map((f) => (f.eating_out ? `${f.name} (ate out)` : f.name.split(",")[0])).join(", "),
                kcal: sum(items).kcal,
                leftOut: (forPlan.get(name)?.leftOut ?? []).map((x) => x.name),
              }))}
              plans={panelPlans}
            />
          </div>
        ) : null}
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
            {eaten.length ? (
              <>
                {(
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
                        {t ? ` of ${n === "Energy" ? `${fmt(t)} kcal` : `${t} g`} (${Math.round((v / t) * 100)}%)` : ""}
                      </span>
                    </div>
                    {t ? (
                      <div className={`mbar-track${v > t * 1.05 ? " over" : ""}`} style={{ height: 6 }}>
                        <i style={{ width: `${Math.min(100, (v / t) * 100)}%` }} />
                      </div>
                    ) : null}
                  </div>
                ))}
                {total.fibre_g ? <span className="muted small">Fibre {g(total.fibre_g)} g{target?.fibre_g ? ` of ${target.fibre_g} g` : ""}</span> : null}
              </>
            ) : null}
            {mealList.map(([meal, items]) => {
              const t = sum(items);
              return (
                <div key={meal} className="dl-meal">
                  <div className="dl-meal-head">
                    <b>{meal}</b>
                    <span className="muted small num">
                      {fmt(t.kcal)} kcal · {g(t.protein_g)}P {g(t.carbs_g)}C {g(t.fat_g)}F
                    </span>
                  </div>
                  {items.map((f) => (
                    <div key={f.id} className="dl-item">
                      <span>
                        {f.name}
                        <span className="muted"> · {amountText(f.food_id ? foodById.get(f.food_id) : null, Number(f.grams))}</span>
                        {f.eating_out ? <span className="muted"> · ate out</span> : null}
                      </span>
                      <span className="m">
                        {fmt(f.kcal)} kcal · {g(f.protein_g)}P {g(f.carbs_g)}C {g(f.fat_g)}F
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </>
        )}
        {water || target?.water_ml ? (
          <span className="muted small">
            Water {(water / 1000).toLocaleString("en-GB")} L{target?.water_ml ? ` of ${(target.water_ml / 1000).toLocaleString("en-GB")} L` : ""}
          </span>
        ) : null}
        {nd?.note ? <p className="small" style={{ margin: 0 }}>“{nd.note as string}”</p> : null}
      </div>

      <div className="card">
        <h2>Training</h2>
        {dayLogs.length ? (
          dayLogs.map((l) => <WorkoutLogCard key={l.id} log={l} clientId={c.id} first={first} tz={tz} x={extras} />)
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            No workout logged.
          </p>
        )}
        {dayLogs.length ? <span className="muted small">Weight × reps. A + means they did the intensifier.</span> : null}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>Cardio and classes</h2>
          {daySteps != null ? (
            <span className="small muted num">
              {fmt(daySteps)}
              {stepTarget ? ` of ${fmt(stepTarget)}` : ""} steps
            </span>
          ) : null}
        </div>
        {dayCardio.length ? (
          dayCardio.map((l) => (
            <div key={l.id} className="dl-item">
              <span>
                {l.kind}
                {l.class_type ? <span className="muted"> · {classTypeLabel(l.class_type)} class</span> : null}
                {l.note ? <span className="muted small" style={{ display: "block" }}>“{l.note}”</span> : null}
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
    </>
  );
}
