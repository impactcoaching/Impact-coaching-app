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
import { StepsTile } from "@/components/home/StepsTile";
import { EditHome } from "@/components/home/EditHome";
import { CheckinTile, CountdownCard, FoodCard, WeekCard, WorkoutCard } from "@/components/home/Cards";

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
      {on("food") ? (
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
      {on("workout") && (h.workout.hasProgramme || !pending) ? <WorkoutCard workout={h.workout.today} done={h.workout.done} restDay={h.workout.restDay} /> : null}
      {on("tiles") ? (
        <div className="home-tiles">
          <StepsTile date={today} steps={h.steps.today} target={h.steps.target} readOnly={readOnly} />
          <CheckinTile state={h.checkin.state} day={h.checkin.day} inDays={h.checkin.inDays} />
        </div>
      ) : null}
      {on("water") ? <WaterCard date={today} ml={h.water.ml} target={h.water.target} peak={inPeak} readOnly={readOnly} /> : null}
      {on("habits") ? <HabitsToday date={today} habits={h.habits.pinned} values={h.habits.values} total={h.habits.all.length} readOnly={readOnly} /> : null}
      {on("week") ? <WeekCard days={h.week} todayIndex={h.todayIndex} /> : null}

      <EditHome choices={h.choices} variant="wide" readOnly={readOnly} />

      {!pending ? (
        <div className="row" style={{ justifyContent: "center" }}>
          <Link href="/app/progress" className="btn">
            Progress photos
          </Link>
          <PdfDownload href={`/api/pdf?client=${user.id}&kind=full`} label="My plan as a PDF" />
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
