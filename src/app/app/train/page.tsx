import { clientNote } from "@/lib/notes";
import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { needsGpCheck } from "@/lib/trial-server";
import { confirmGp } from "@/app/actions/intake";
import { isoWeekday, todayIn } from "@/lib/nutrition";
import { dateIn, daysText, workoutDays } from "@/lib/training";
import { WEEKDAYS, weekOf, type CardioLog, type CardioPlan, type CardioSession } from "@/lib/cardio";
import { CardioCard } from "./CardioCard";
import { loadFeatures } from "@/lib/features-server";
import { ClassesCard, type OwnClass } from "./ClassesCard";
import { PdfDownload } from "@/components/PdfDownload";
import { nextHoliday, stageBasics } from "@/lib/stage-server";
import { HOLIDAY_TRAIN } from "@/lib/stage";
import { copyWorkout, startEmptyWorkout } from "@/app/actions/own-plans";
import { ClientTrainDays } from "@/components/TrainDays";
import { loadDaySessions, usualDays } from "@/lib/training-days-server";
import { canSwapUpperLower } from "@/lib/training-days";
import { getBrand } from "@/lib/brand-server";
import { athleteLine, readAthlete, sportOn, sportShort } from "@/lib/athlete";

export default async function TrainPage({ searchParams }: { searchParams: Promise<{ done?: string; next?: string; gp?: string; removed?: string; saved?: string; err?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile, mode } = await requireClientView();
  const sp = await searchParams;
  const today = todayIn(profile.time_zone);
  const week = weekOf(today);
  // logged_by arrives with 0071_coach_logged.sql; read without it until that's run.
  const readLogs = (cols: string) => supabase.from("workout_logs").select(cols).eq("client_id", user.id).order("started_at", { ascending: false }).limit(50);
  type LogRow = { id: string; workout_id: string | null; workout_name: string; started_at: string; finished_at: string | null; logged_by?: string | null };
  // Speed: everything that doesn't depend on the programme is fetched in one go, rather than one after another.
  const [
    f,
    gpCheck,
    { data: prog },
    { data: ownProg },
    logs,
    [{ data: cPlan }, { data: cSessions }, { data: cLogs }, { data: steps }, stage, { holiday, away }, { data: posing }, { data: ownClasses }],
    { data: daysRow, error: daysErr },
    usual,
    { data: cset },
  ] = await Promise.all([
    // Feature switches (0075).
    loadFeatures(supabase, user.id),
    needsGpCheck(supabase, profile),
    supabase.from("programmes").select("id, name, notes, template_name").eq("client_id", user.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // Their own workouts, kept in a "My workouts" programme that's never the live one (0040_own_plans.sql, every plan from 0050).
    supabase.from("programmes").select("id, workouts(*, workout_exercises(count))").eq("client_id", user.id).eq("client_made", true).limit(1).maybeSingle(),
    readLogs("id, workout_id, workout_name, started_at, finished_at, logged_by").then(async (first) =>
      ((first.error ? (await readLogs("id, workout_id, workout_name, started_at, finished_at")).data : first.data) ?? []) as unknown as LogRow[],
    ),
    Promise.all([
      supabase.from("cardio_plans").select("*").eq("client_id", user.id).maybeSingle<CardioPlan>(),
      supabase.from("cardio_sessions").select("*").eq("client_id", user.id).order("position"),
      supabase.from("cardio_logs").select("*").eq("client_id", user.id).gte("log_date", week.start).lte("log_date", week.end).order("log_date"),
      supabase.from("step_logs").select("steps").eq("client_id", user.id).eq("log_date", today).maybeSingle(),
      stageBasics(supabase, user.id),
      nextHoliday(supabase, user.id, today),
      supabase.from("posing_logs").select("minutes").eq("client_id", user.id).gte("log_date", week.start).lte("log_date", week.end),
      supabase.from("client_classes").select("id, name, class_type").eq("client_id", user.id).order("name"),
    ]),
    // Their usual training days (0056). Before it's run there's no column, so the picker just doesn't show.
    supabase.from("client_intake").select("train_days").eq("client_id", user.id).maybeSingle(),
    usualDays(supabase, user.id, profile.time_zone),
    // "*" so this works before 0099_athlete_setup.sql adds the athlete column.
    supabase.from("client_settings").select("*").eq("client_id", user.id).maybeSingle(),
  ]);
  const athlete = readAthlete((cset as Record<string, unknown> | null)?.athlete);
  if (gpCheck) {
    return (
      <>
        <span className="eyebrow">Train</span>
        <h1>
          Train<span>one quick check</span>
        </h1>
        <form action={confirmGp} className="card">
          <h2>Check with your GP first</h2>
          <p className="muted" style={{ margin: 0 }}>
            You answered yes to one of the health questions, so please check with your GP that exercise is OK for you before you start. Your workouts unlock once you&apos;ve ticked the box. Food logging and messages work as normal in the meantime.
          </p>
          {sp.gp ? <p className="alert error" role="alert">Please tick the box first.</p> : null}
          <label className="check">
            <input type="checkbox" name="gp" required />
            <span>I&apos;ve checked with my GP and they&apos;re happy for me to exercise.</span>
          </label>
          <button className="btn primary">Unlock my workouts</button>
        </form>
      </>
    );
  }
  const finishedIds = logs.filter((l) => l.finished_at).map((l) => l.id);
  const [{ data: workouts }, { data: videoRows }, daySessionsAll] = await Promise.all([
    prog ? supabase.from("workouts").select("*, workout_exercises(count)").eq("programme_id", prog.id).order("position") : Promise.resolve({ data: null }),
    // Which recent workouts have set videos (they open to a "Your videos" list with Compare).
    finishedIds.length ? supabase.from("set_logs").select("log_id").in("log_id", finishedIds).not("video_path", "is", null) : Promise.resolve({ data: null }),
    prog && !daysErr ? loadDaySessions(supabase, prog.id) : Promise.resolve([]),
  ]);
  const selfGuided = profile.status === "self_guided";
  type OwnW = { id: string; name: string; position: number; draft?: boolean; workout_exercises: { count: number }[] };
  const mine = ((ownProg?.workouts as OwnW[] | undefined) ?? []).filter((w) => !w.draft).sort((a, b) => a.position - b.position);
  const posingTarget = (stage.settings?.posing_sessions as number | null) ?? null;
  const posingDone = (posing ?? []).length;
  // Every finished workout (up to their last 50), newest first. The first 5 show; the rest sit under "Older workouts"
  // (a client couldn't find anything older than a fortnight before, 8 Dec NZ).
  const finished = (logs ?? []).filter((l) => l.finished_at);
  const recent = finished.slice(0, 5);
  const older = finished.slice(5);
  // Which recent workouts have set videos (they open to a "Your videos" list with Compare).
  const withVideos = new Set<string>();
  (videoRows ?? []).forEach((r) => withVideos.add(r.log_id as string));
  const last = new Map<string, string>();
  (logs ?? []).forEach((l) => l.workout_id && !last.has(l.workout_id) && last.set(l.workout_id, l.started_at));

  // Set days. Each log this week ticks off the earliest set day of that workout, so a
  // session done a day late still counts.
  const list = workouts ?? [];
  const todayN = isoWeekday(today);
  const hasDays = list.some((w) => workoutDays(w).length);
  const allSet = list.length > 0 && list.every((w) => workoutDays(w).length);
  const doneThisWeek = new Map<string, number>();
  (logs ?? []).forEach((l) => {
    const d = dateIn(l.started_at, profile.time_zone);
    if (l.workout_id && d >= week.start && d <= week.end) doneThisWeek.set(l.workout_id, (doneThisWeek.get(l.workout_id) ?? 0) + 1);
  });
  const ticked = new Set<string>(); // `${workoutId}:${day}`
  list.forEach((w) => workoutDays(w).slice(0, doneThisWeek.get(w.id) ?? 0).forEach((d) => ticked.add(`${w.id}:${d}`)));
  const weekPlan = WEEKDAYS.map((_, i) => list.filter((w) => workoutDays(w).includes(i + 1)));
  const todays = weekPlan[todayN - 1];
  const sportToday = sportOn(athlete, todayN);
  // An athlete's week shows everything they do: sessions, club nights, matches and set cardio.
  const cardioDays = new Set(athlete && f.cardio ? ((cSessions ?? []) as CardioSession[]).map((c) => c.day) : []);

  // Their usual training days (0056). Before it's run there's no column, so the picker just doesn't show.
  const daySessions = list.length > 1 ? daySessionsAll : [];
  const trainDays = daySessions.length ? (
    <ClientTrainDays
      initial={(daysRow?.train_days as number[] | null) ?? null}
      sessions={daySessions}
      canSwap={(profile.status === "trial" || profile.status === "self_guided") && canSwapUpperLower(prog?.template_name as string | null, daySessions)}
      suggested={usual}
    />
  ) : null;

  const myWorkouts = (
      <section className="card stack" style={{ gap: 10 }}>
        <span className="eyebrow">My workouts</span>
        {mine.length ? (
          mine.map((w) => {
            const n = w.workout_exercises[0]?.count ?? 0;
            const when = last.get(w.id);
            return (
              <div key={w.id} className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                <Link href={`/app/train/mine/${w.id}`} style={{ color: "var(--fg)", textDecoration: "none", minWidth: 0 }}>
                  <b>{w.name}</b>
                  <span className="muted small" style={{ display: "block" }}>
                    {n} exercise{n === 1 ? "" : "s"}
                    {when ? ` · last done ${new Date(when).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: profile.time_zone || "Europe/London" })}` : " · not done yet"} · Edit
                  </span>
                </Link>
                <Link href={`/app/train/${w.id}`} className="btn primary small">
                  Start
                </Link>
              </div>
            );
          })
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            {selfGuided
              ? `Build your own, copy one of ${COACH_NAME}'s below and make it yours, or just start training and save it at the end.`
              : `Training somewhere different or fancy an extra session? Build your own, or just start training and save it at the end. ${COACH_NAME}'s programme stays your plan.`}
          </p>
        )}
        <Link href="/app/train/mine/new" className={selfGuided ? "btn primary" : "btn"}>
          + Build a workout
        </Link>
        <form action={startEmptyWorkout}>
          <button className="btn" style={{ width: "100%" }}>
            Start an empty workout
          </button>
        </form>
      </section>
  );

  const logItem = (l: LogRow) => (
    <li key={l.id}>
      <Link href={`/app/train/log/${l.id}`} className="rlog">
        <span>
          <b>{l.workout_name}</b>
          <span className="muted small">
            {" "}
            · {new Date(l.started_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: profile.time_zone || "Europe/London" })}
            {l.logged_by && l.logged_by !== user.id ? ` · logged with ${COACH_NAME}` : ""}
          </span>
        </span>
        <span className="link small">{withVideos.has(l.id) ? "🎥 Videos ›" : "Open ›"}</span>
      </Link>
    </li>
  );

  return (
    <>
      <span className="eyebrow">Train</span>
      <h1>
        Train<span>{prog?.name ?? "your sessions"}</span>
      </h1>
      {athlete ? <span className="muted small">{athleteLine(athlete, today)}</span> : null}
      {sp.done ? (
        <p className="alert ok">
          {mode === "view" ? `${sp.done} is saved to ${profile.full_name ? `${profile.full_name.split(" ")[0]}'s` : "their"} Recent workouts.` : `Nice work. ${sp.done} is saved and ${COACH_NAME} can see it. Put something in wrong? Fix it under Recent workouts.`}
          {sp.next ? (
            <>
              <br />
              <b>Next time:</b> {sp.next.slice(0, 400)}.
            </>
          ) : null}
        </p>
      ) : null}
      {sp.removed ? <p className="alert ok">That workout has been deleted.</p> : null}
      {sp.saved ? <p className="alert ok">{sp.saved} is saved in My workouts.</p> : null}
      {sp.err ? <p className="alert error">{sp.err}</p> : null}
      {selfGuided ? myWorkouts : null}
      {selfGuided && prog ? <span className="eyebrow">{COACH_NAME}&apos;s plan for you · optional</span> : null}
      {away && holiday ? (
        <Link href="/app/holiday" className="st-banner">
          <b>Holiday mode · {HOLIDAY_TRAIN[holiday.train].label}</b>
          <small>
            {holiday.train === "rest"
              ? "Rest week. Walk lots, sleep well."
              : holiday.train === "full"
                ? "Your usual sessions."
                : "Exercises that need kit you won't have are swapped in each workout. Same sets and reps."}
          </small>
        </Link>
      ) : null}
      {f.stage && stage.competes && profile.status !== "trial" && profile.status !== "self_guided" ? (
        <Link href="/app/posing" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <span className="eyebrow">Posing</span>
            <span className="muted small num">{posingTarget ? `${posingDone} of ${posingTarget} this week` : `${posingDone} this week`}</span>
          </div>
          {posingTarget ? (
            <div className="mbar-track">
              <i style={{ width: `${Math.min(100, (posingDone / posingTarget) * 100)}%` }} />
            </div>
          ) : null}
          <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
            Practise your poses ›
          </span>
        </Link>
      ) : null}
      {!prog && selfGuided ? null : !prog ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            {profile.status === "trial" ? `${COACH_NAME} is writing your trial workouts around your answers and your gym. They'll show here as soon as they're ready.` : `${COACH_NAME} is building your programme. It'll show here as soon as it's ready.`}
          </p>
        </div>
      ) : (
        <div className="stack">
          {clientNote(prog.notes) ? <p className="alert">{clientNote(prog.notes)}</p> : null}
          {hasDays ? (
            <div className="card">
              <span className="eyebrow">Today, {WEEKDAYS[todayN - 1]}</span>
              {sportToday ? (
                <div>
                  <h2 style={{ margin: 0 }}>{sportToday === "Match" ? "Match day" : "Club training"}</h2>
                  {sportToday === "Match" && !todays.length ? <span className="muted small">No gym work today. Go and enjoy it.</span> : sportToday !== "Match" && todays.length ? <span className="muted small">Lift first if you can, with a few hours between.</span> : null}
                </div>
              ) : null}
              {todays.length ? (
                todays.map((w) => {
                  const done = ticked.has(`${w.id}:${todayN}`);
                  return (
                    <div key={w.id} className="row" style={{ justifyContent: "space-between" }}>
                      <div>
                        <h2 style={{ margin: 0 }}>{w.name}</h2>
                        <span className="muted small">{done ? "Done. Nice work." : "This is today's session."}</span>
                      </div>
                      {done ? (
                        <span className="chip">Done ✓</span>
                      ) : (
                        <Link href={`/app/train/${w.id}`} className="btn primary">
                          Start
                        </Link>
                      )}
                    </div>
                  );
                })
              ) : sportToday ? null : (
                <>
                  <h2 style={{ margin: 0 }}>{allSet ? "Rest day" : "No set session today"}</h2>
                  <p className="muted small" style={{ margin: 0 }}>
                    {allSet
                      ? "Recovery is where the training pays off, so enjoy it. If you missed a session this week, you can catch up on it below."
                      : "If you're training today, pick a session below."}
                  </p>
                </>
              )}
              <div className="week-plan" aria-label="Your week">
                {WEEKDAYS.map((d, i) => {
                  const ws = weekPlan[i];
                  const on = [...ws.map((w) => w.name), sportShort(athlete, i + 1), cardioDays.has(i + 1) ? "Cardio" : null].filter(Boolean);
                  const allDone = ws.length > 0 && ws.every((w) => ticked.has(`${w.id}:${i + 1}`));
                  return (
                    <div key={d} className={[on.length ? "on" : "", i + 1 === todayN ? "today" : ""].join(" ").trim() || undefined}>
                      <b>{d}</b>
                      <span>{on.length ? on.join(", ") : allSet ? "Rest" : "–"}</span>
                      {allDone ? <span className="wp-tick" aria-label="done">✓</span> : null}
                    </div>
                  );
                })}
              </div>
              {trainDays}
            </div>
          ) : trainDays ? (
            <div className="card">{trainDays}</div>
          ) : null}
          <div className="title-row" style={{ alignItems: "center", marginTop: hasDays ? 8 : 0, justifyContent: hasDays ? "space-between" : "flex-end" }}>
            {hasDays ? <h2 style={{ margin: 0 }}>All sessions</h2> : null}
            <PdfDownload href={`/api/pdf?client=${user.id}&kind=programme`} label="Download my programme" title="Save my programme" />
          </div>
          {list.map((w) => {
            const n = (w.workout_exercises as unknown as { count: number }[])[0]?.count ?? 0;
            const when = last.get(w.id);
            const card = (
              <Link key={w.id} href={`/app/train/${w.id}`} className="card" data-tour="workout" style={{ textDecoration: "none", color: "var(--fg)" }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div>
                    <h2>{w.name}</h2>
                    <span className="muted small">
                      {hasDays ? `${daysText(workoutDays(w))} · ` : ""}
                      {n} exercise{n === 1 ? "" : "s"}
                      {when ? ` · last done ${new Date(when).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: profile.time_zone || "Europe/London" })}` : " · not done yet"}
                    </span>
                  </div>
                  <span className="chip pink">Start ›</span>
                </div>
              </Link>
            );
            return selfGuided ? (
              <div key={w.id} className="stack" style={{ gap: 6 }}>
                {card}
                <form action={copyWorkout} style={{ alignSelf: "flex-end" }}>
                  <input type="hidden" name="workout_id" value={w.id} />
                  <button className="btn small">Copy and edit</button>
                </form>
              </div>
            ) : (
              card
            );
          })}
        </div>
      )}
      {!selfGuided && f.own && ["active", "trial", "paused"].includes(profile.status) ? myWorkouts : null}
      {recent.length ? (
        <section className="card stack" style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Recent workouts</h2>
            <span className="muted small">Tap one to see it or fix it</span>
          </div>
          <ul className="clist">{recent.map(logItem)}</ul>
          {older.length ? (
            <details className="older-logs">
              <summary className="small">
                Older workouts <span className="muted">· {older.length}</span>
              </summary>
              <ul className="clist">{older.map(logItem)}</ul>
            </details>
          ) : null}
          {f.history ? (
            <Link href="/app/history" className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
              See every day in History ›
            </Link>
          ) : null}
        </section>
      ) : null}
      {f.cardio ? <CardioCard today={today} plan={cPlan ?? null} sessions={(cSessions ?? []) as CardioSession[]} logs={(cLogs ?? []) as CardioLog[]} stepsToday={f.steps ? (steps?.steps ?? null) : null} /> : null}
      {f.classes ? <ClassesCard today={today} logs={((cLogs ?? []) as CardioLog[]).filter((l) => l.class_type)} own={(ownClasses ?? []) as OwnClass[]} /> : null}
    </>
  );
}
