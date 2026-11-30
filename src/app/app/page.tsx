import { ReplayTour } from "@/components/Tour";
import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { daysUntil, shortDate } from "@/lib/peak";
import { currentPeakWeek } from "@/lib/peak-server";
import { TrialHome } from "./TrialHome";
import { PdfDownload } from "@/components/PdfDownload";
import { loadHome } from "@/lib/home-server";
import { cardOn } from "@/lib/home";
import { GOALS } from "@/lib/options";
import { showsKj } from "@/lib/nutrition";
import { WeighInCard } from "@/components/home/WeighInCard";
import { WaterCard } from "@/components/home/WaterCard";
import { HabitsToday } from "@/components/home/HabitsToday";
import { SupplementsToday } from "@/components/home/SupplementsToday";
import { dosesPerDay } from "@/lib/supplements";
import { StepsTile } from "@/components/home/StepsTile";
import { EditHome } from "@/components/home/EditHome";
import { CheckinTile, CountdownCard, FoodCard, WeekCard, WorkoutCard } from "@/components/home/Cards";
import { HolidayBanner, HolidayFoodCard, PrepCard } from "@/components/home/StageCards";
import { RecoveryCard } from "@/components/home/RecoveryCard";
import { hasConsent } from "@/lib/checkins-server";
import { nextHoliday, recoveryPlan, stageBasics } from "@/lib/stage-server";
import { recoveryWeek, recoveryWeekStart, showDateFor, weeksOut } from "@/lib/stage";
import { addDays } from "@/lib/nutrition";

export default async function ClientHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { supabase, user, profile, readOnly } = await requireClientView();
  const sp = await searchParams;
  if (profile.status === "trial") return <TrialHome supabase={supabase} profile={profile} welcome={sp.welcome} readOnly={readOnly} />;
  const h = await loadHome(supabase, profile);
  const today = h.today;
  const peak = profile.status === "active" ? await currentPeakWeek(supabase, user.id, today) : null;
  const until = peak ? daysUntil(peak.week.show_date, today) : null;
  const inPeak = until != null && until >= 0 && until <= 6;
  const first = (profile.full_name ?? "").split(" ")[0] || "there";

  const on = (id: Parameters<typeof cardOn>[1]) => cardOn(h.choices, id);
  const pending = profile.status === "pending";
  const dateLine = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  // Holiday mode, recovery after a show, and My prep for competitors.
  const [{ holiday, away }, recovery, stage] = await Promise.all([nextHoliday(supabase, user.id, today), recoveryPlan(supabase, user.id), stageBasics(supabase, user.id)]);
  const showBanner = !!holiday && (away || holiday.starts_on <= addDays(today, 7));
  const recWeek = recovery?.is_live ? recoveryWeek(recovery, today) : null;
  const [recWeights, recCheck, cycleOk, prepRows] = await Promise.all([
    recovery && recWeek
      ? supabase.from("weight_logs").select("log_date, weight_kg").eq("client_id", user.id).gte("log_date", addDays(recovery.start_date, -7)).lte("log_date", today).order("log_date").then((r) => r.data ?? [])
      : Promise.resolve([]),
    recovery && recWeek
      ? supabase.from("recovery_checks").select("hunger, energy, mood, sleep, period").eq("client_id", user.id).eq("week_start", recoveryWeekStart(recovery, recWeek)).maybeSingle().then((r) => r.data)
      : Promise.resolve(null),
    recWeek && stage.intake?.sex === "female" && stage.intake?.cycle_tracking ? hasConsent(supabase, user.id, "cycle_data") : Promise.resolve(false),
    stage.competes && !pending ? supabase.from("prep_tasks").select("title, weeks_out, done_at").eq("client_id", user.id).then((r) => r.data ?? []) : Promise.resolve(null),
  ]);
  const showDate = showDateFor(stage.settings, stage.intake);
  const out = showDate ? weeksOut(showDate, today) : null;
  const prep = prepRows
    ? (() => {
        const open = prepRows.filter((t) => !t.done_at).sort((a, b) => (b.weeks_out ?? -1) - (a.weeks_out ?? -1));
        const n = open[0];
        return { done: prepRows.length - open.length, total: prepRows.length, next: n ? { title: n.title as string, late: n.weeks_out != null && out != null && n.weeks_out >= out } : null };
      })()
    : null;
  const showPrep = !!prep && (showDate == null || daysUntil(showDate, today) >= 0);
  const holidayFood = away ? holiday!.food : "track";
  const holidayRest = away && holiday!.train === "rest";
  // Supplements to tick today. Training/rest day ones only show on those days, when the programme has set days.
  const trainingToday = !holidayRest && (!!h.workout.today || h.workout.done);
  const restToday = holidayRest || h.workout.restDay;
  const known = trainingToday || restToday;
  const suppsToday = h.supplements.filter(
    (s) => dosesPerDay(s) > 0 && (!known || (s.often !== "training" || trainingToday) && (s.often !== "rest" || restToday)),
  );

  // Countdown to the show or goal date they gave at sign-up (the peak week card takes over in the last weeks).
  const goalDays = h.intake?.goal_date ? daysUntil(h.intake.goal_date, today) : null;
  const goalLabel = GOALS.find((g) => g.value === h.intake?.goal)?.label;
  const countdown =
    goalDays != null && goalDays >= 0 && !peak
      ? h.intake?.competes
        ? { title: goalDays === 0 ? "It's show day" : "to show day", sub: [h.intake.federation, h.intake.division, shortDate(h.intake.goal_date!)].filter(Boolean).join(" · ") }
        : { title: goalDays === 0 ? "Goal day" : "to your goal date", sub: [goalLabel, shortDate(h.intake!.goal_date!)].filter(Boolean).join(" · ") }
      : null;

  return (
    <>
      <div className="home-hello">
        <span className="eyebrow">Home</span>
        <EditHome choices={h.choices} variant="pill" readOnly={readOnly} />
      </div>
      <h1>
        Hi {first}
        <span>{pending ? "nearly there" : "let's go"}</span>
      </h1>
      <span className="muted small" style={{ marginTop: -6 }}>
        {dateLine}
      </span>
      {sp.welcome === "full" ? (
        <p className="alert ok">Thanks! The free trial places are all taken right now, so your answers have gone straight to Adam. He&apos;ll be in touch about starting.</p>
      ) : sp.welcome === "added" ? (
        <p className="alert ok">Thanks! You&apos;re all set up. Adam will let you know when your plan is ready.</p>
      ) : sp.welcome ? (
        <p className="alert ok">Thanks! Your answers are with Adam.</p>
      ) : null}

      {peak && until != null ? (
        <Link href="/app/peak" className="card peakcard">
          <span className="eyebrow">Peak week · show {shortDate(peak.week.show_date)}</span>
          <h2>{until > 0 ? `${until} day${until === 1 ? "" : "s"} to go` : until === 0 ? "It's show day" : "Show done. Well done!"}</h2>
          <span className="small">See today&apos;s plan from Adam →</span>
        </Link>
      ) : null}

      {showBanner ? <HolidayBanner holiday={holiday!} away={away} /> : null}
      {recovery && recWeek ? (
        <RecoveryCard
          plan={recovery}
          week={recWeek}
          today={today}
          weights={recWeights.map((w) => ({ log_date: w.log_date as string, weight_kg: Number(w.weight_kg) }))}
          check={recCheck ? { hunger: recCheck.hunger, energy: recCheck.energy, mood: recCheck.mood, sleep: recCheck.sleep, period: recCheck.period } : null}
          askPeriod={cycleOk}
          readOnly={readOnly}
        />
      ) : null}

      {pending ? (
        <div className="card">
          <h2>What happens next</h2>
          <p className="muted" style={{ margin: 0 }}>
            Adam reads your answers and builds your first training and nutrition plan. You&apos;ll get a message here when it&apos;s ready, usually within 2 working days.
          </p>
        </div>
      ) : null}

      {on("goal") && countdown ? <CountdownCard days={goalDays!} title={countdown.title} sub={countdown.sub} /> : null}
      {h.weighIns === "daily" ? <WeighInCard date={today} logs={h.weights} unit={h.weightUnit} readOnly={readOnly} /> : null}
      {showPrep && prep ? <PrepCard done={prep.done} total={prep.total} next={prep.next} /> : null}
      {on("food") && holidayFood === "simple" ? (
        <HolidayFoodCard protein={h.food.eaten.protein_g} proteinTarget={h.food.target?.protein_g ?? null} steps={h.steps.today} stepsTarget={h.steps.target ?? null} />
      ) : on("food") && holidayFood === "track" ? (
        <FoodCard
          style={h.food.style}
          target={h.food.target}
          eaten={h.food.eaten}
          kj={showsKj(profile.country)}
          meals={h.food.meals}
          portions={h.food.portions}
          waiting={!h.food.hasPlan}
        />
      ) : null}
      {on("workout") && (h.workout.hasProgramme || !pending) ? <WorkoutCard workout={holidayRest ? null : h.workout.today} done={h.workout.done} restDay={holidayRest || h.workout.restDay} /> : null}
      {on("tiles") ? (
        h.steps.target ? (
          <div className="home-tiles">
            <StepsTile date={today} steps={h.steps.today} target={h.steps.target} readOnly={readOnly} />
            <CheckinTile state={h.checkin.state} day={h.checkin.day} inDays={h.checkin.inDays} pausedUntil={away ? holiday!.ends_on : null} />
          </div>
        ) : (
          // No step target on their plan, so no steps on Home (Adam, 30 Nov): just the check-in.
          <CheckinTile state={h.checkin.state} day={h.checkin.day} inDays={h.checkin.inDays} pausedUntil={away ? holiday!.ends_on : null} />
        )
      ) : null}
      {on("water") ? <WaterCard date={today} ml={h.water.ml} target={h.water.target} peak={inPeak} readOnly={readOnly} /> : null}
      {on("habits") ? <HabitsToday date={today} habits={h.habits.pinned} values={h.habits.values} total={h.habits.all.length} readOnly={readOnly} /> : null}
      {on("supps") ? <SupplementsToday date={today} items={suppsToday} values={h.habits.values} readOnly={readOnly} /> : null}
      {on("week") ? <WeekCard days={h.week} todayIndex={h.todayIndex} /> : null}

      <EditHome choices={h.choices} variant="wide" readOnly={readOnly} />

      {!pending ? (
        <div className="row" style={{ justifyContent: "center" }}>
          <Link href="/app/progress" className="btn">
            Progress photos
          </Link>
          <PdfDownload href={`/api/pdf?client=${user.id}&kind=full`} label="My plan as a PDF" />
          {holiday ? null : (
            <Link href="/app/holiday" className="btn">
              Going away?
            </Link>
          )}
        </div>
      ) : null}
      <div className="stack small" style={{ textAlign: "center", paddingTop: 8, gap: 6, alignItems: "center" }}>
        <ReplayTour />
        <Link href="/privacy" className="muted">
          Privacy policy
        </Link>
      </div>
    </>
  );
}
