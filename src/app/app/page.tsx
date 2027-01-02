import { ReplayTour } from "@/components/Tour";
import { TrainDaysAskCard } from "@/components/TrainDaysAskCard";
import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { daysUntil, shortDate } from "@/lib/peak";
import { currentPeakWeek } from "@/lib/peak-server";
import { TrialHome } from "./TrialHome";
import { PdfDownload } from "@/components/PdfDownload";
import { Icon } from "@/components/Icons";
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
import { addDays, todayIn } from "@/lib/nutrition";
import { nextCheckinOn, streak } from "@/lib/self-guided";
import { StreakCard } from "@/components/home/StreakCard";
import { UpgradeCard } from "@/components/home/UpgradeCard";
import { upgradeNudge } from "@/lib/upgrade";
import { cap } from "@/lib/brand";
import { getBrand } from "@/lib/brand-server";
import { loadClientVault } from "@/lib/vault-server";
import { isNew } from "@/lib/vault";
import { applyRoadmap, loadRoadmap } from "@/lib/roadmap-server";
import { RoadmapCard } from "@/components/home/RoadmapCard";
import { loadFeatures } from "@/lib/features-server";
import { openFormsFor } from "@/lib/forms-server";
import { FormCards } from "@/components/home/FormCards";
import { DailyCheckinCard } from "@/components/home/DailyCheckinCard";
import { loadDailyToday, loadDailyWeek } from "@/lib/daily-checkin-server";
import { loadInPerson } from "@/lib/in-person-server";
import { seesYou } from "@/lib/in-person";
import { SessionsCard } from "@/components/home/SessionsCard";
import { NewHereCard } from "@/components/guide/FirstWeek";
import { jobsFor } from "@/lib/new-client-guide";
import { loadFirstWeek } from "@/lib/new-client-guide-server";

export default async function ClientHome({ searchParams }: { searchParams: Promise<{ welcome?: string; sessions?: string }> }) {
  const { COACH_NAME, HE, HIM } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const sp = await searchParams;
  if (profile.status === "trial") return <TrialHome supabase={supabase} profile={profile} welcome={sp.welcome} readOnly={readOnly} />;
  // Roadmap (0066): a phase that has started switches its plans over before Home loads them.
  if (profile.status !== "pending" && !readOnly) await applyRoadmap(user.id, profile.time_zone);
  const today = todayIn(profile.time_zone);
  const pending = profile.status === "pending";
  const selfGuided = profile.status === "self_guided";
  // Speed: everything Home needs is fetched in one go rather than one after another.
  // Anything a feature switch hides is still dropped below; it just costs nothing extra to ask at the same time.
  const [h, f, peakRaw, hold, sg, { holiday, away }, recovery, stage, vaultRaw, roadmap, forms, daily, ip, firstWeek] = await Promise.all([
    loadHome(supabase, profile),
    // Feature switches (0075).
    loadFeatures(supabase, user.id),
    profile.status === "active" ? currentPeakWeek(supabase, user.id, today) : Promise.resolve(null),
    // Self-guided waiting for Adam's OK after a health answer (0044). Before that SQL there's no table: no hold.
    pending ? supabase.from("sg_holds").select("reason").eq("client_id", user.id).maybeSingle().then((r) => r.data as { reason: string } | null) : Promise.resolve(null),
    selfGuided
      ? Promise.all([
          supabase.from("sg_plans").select("started_at, break_until").eq("client_id", user.id).maybeSingle(),
          supabase.from("sg_reviews").select("created_at").eq("client_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
          supabase.from("checkins").select("created_at").eq("client_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
          // Streaks: weigh-ins and food days, last 4 weeks.
          supabase.from("weight_logs").select("log_date").eq("client_id", user.id).gte("log_date", addDays(today, -27)).lte("log_date", today),
          supabase.from("food_logs").select("log_date").eq("client_id", user.id).gte("log_date", addDays(today, -27)).lte("log_date", today),
        ]).then(([p, r, c, w, fl]) => {
          const n = nextCheckinOn(p.data?.started_at ?? null, r.data?.created_at ?? null, c.data?.created_at ?? null, today);
          return {
            next: n.on,
            week1: n.week1,
            breakUntil: p.data?.break_until as string | null,
            started: !!p.data?.started_at,
            weigh: streak((w.data ?? []).map((x) => x.log_date as string), today),
            food: streak((fl.data ?? []).map((x) => x.log_date as string), today),
          };
        })
      : Promise.resolve(null),
    // Holiday mode, recovery after a show, and My prep for competitors.
    nextHoliday(supabase, user.id, today),
    recoveryPlan(supabase, user.id),
    stageBasics(supabase, user.id),
    // Vault: shown in the quick links once something is shared with them (0065).
    pending ? Promise.resolve(null) : loadClientVault(supabase, profile),
    // Only shown when Adam has turned it on.
    pending ? Promise.resolve(null) : loadRoadmap(supabase, user.id, today),
    // Forms from the coach waiting to be filled in (0088). Before that SQL: none.
    pending ? Promise.resolve([]) : openFormsFor(supabase, user.id),
    // Daily mini check-in (0094): today's, and how many since their last check-in.
    pending
      ? Promise.resolve(null)
      : supabase
          .from("checkins")
          .select("created_at")
          .eq("client_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
          .then(async ({ data: last }) => {
            const [entry, week] = await Promise.all([
              loadDailyToday(supabase, user.id, today),
              loadDailyWeek(supabase, user.id, { after: (last?.created_at as string | undefined) ?? null, upToDate: today }),
            ]);
            return { entry, days: week.days };
          }),
    // Sessions with the coach in person (0095).
    pending ? Promise.resolve(null) : loadInPerson(supabase, user.id),
    // New clients: what they've done so far, for "New here? Start with this". Null for everyone else.
    loadFirstWeek(supabase, profile),
  ]);
  // Cards whose feature is off aren't offered in Edit home either.
  const offCards = ([["water", f.water], ["habits", f.habits], ["supps", f.supps], ["daily", f.daily && (selfGuided || f.checkins)]] as const).filter(([, on]) => !on).map(([id]) => id);
  const peak = f.peak ? peakRaw : null;
  const until = peak ? daysUntil(peak.week.show_date, today) : null;
  const inPeak = until != null && until >= 0 && until <= 6;
  const first = (profile.full_name ?? "").split(" ")[0] || "there";

  const on = (id: Parameters<typeof cardOn>[1]) => cardOn(h.choices, id);
  const dateLine = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const showBanner = !!holiday && (away || holiday.starts_on <= addDays(today, 7));
  const recWeek = recovery?.is_live ? recoveryWeek(recovery, today) : null;
  const [nudge, recWeights, recCheck, cycleOk, prepRows] = await Promise.all([
    // "Upgrade to coaching", only now and then (lib/upgrade.ts).
    selfGuided && sg?.started ? upgradeNudge(supabase, user.id, today) : Promise.resolve(null),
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
  const showPrep = f.stage && !!prep && (showDate == null || daysUntil(showDate, today) >= 0);
  const vault = f.vault ? vaultRaw : null;
  const vaultNew = vault ? vault.items.filter((i) => isNew(i.created_at)).length : 0;
  const showRoadmap = f.roadmap && !!roadmap?.on && roadmap.spans.length > 0;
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
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          {!pending ? <PdfDownload href={`/api/pdf?client=${user.id}&kind=full`} label="Download my plan" title="Save my plan" /> : null}
          <EditHome choices={h.choices} variant="pill" readOnly={readOnly} selfGuided={selfGuided} hidden={offCards} />
        </div>
      </div>
      <h1>
        Hi {first}
        <span>{pending ? "nearly there" : "let's go"}</span>
      </h1>
      <span className="muted small" style={{ marginTop: -6 }}>
        {dateLine}
      </span>
      {sp.welcome === "self" ? (
        <p className="alert ok">You&apos;re in. Your free days have started, and your plan is ready below.</p>
      ) : sp.welcome === "health" || sp.welcome === "needs_adam" ? (
        <p className="alert ok">
          Thanks! {sp.welcome === "health" ? "Because of your health or injury answers" : "From your answers"}, {COACH_NAME} will check self-guided is right for you before your plan starts. Nothing has been charged.
        </p>
      ) : sp.welcome === "competitor" ? (
        <p className="alert ok">Thanks! With a show coming up, you&apos;ll want {COACH_NAME}&apos;s eyes on your prep, so your answers have gone straight to {HIM} for Prep coaching. {cap(HE)}&apos;ll be in touch. Nothing has been charged.</p>
      ) : sp.welcome === "full" ? (
        <p className="alert ok">Thanks! The free trial places are all taken right now, so your answers have gone straight to {COACH_NAME}. {cap(HE)}&apos;ll be in touch about starting.</p>
      ) : sp.welcome === "added" ? (
        <p className="alert ok">Thanks! You&apos;re all set up. {COACH_NAME} will let you know when your plan is ready.</p>
      ) : sp.welcome ? (
        <p className="alert ok">Thanks! Your answers are with {COACH_NAME}.</p>
      ) : null}

      {firstWeek ? <NewHereCard jobs={jobsFor(f, h.weighIns === "daily", firstWeek)} clientId={user.id} readOnly={readOnly} /> : null}

      {peak && until != null ? (
        <Link href="/app/peak" className="card peakcard">
          <span className="eyebrow">Peak week · show {shortDate(peak.week.show_date)}</span>
          <h2>{until > 0 ? `${until} day${until === 1 ? "" : "s"} to go` : until === 0 ? "It's show day" : "Show done. Well done!"}</h2>
          <span className="small">See today&apos;s plan from {COACH_NAME} →</span>
        </Link>
      ) : null}

      {ip && seesYou(ip.coaching) ? <SessionsCard ip={ip} today={today} tz={profile.time_zone} readOnly={readOnly} note={sp.sessions} /> : null}

      <FormCards forms={forms} coachName={COACH_NAME} />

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

      {hold ? (
        <div className="card">
          <h2>Awaiting {COACH_NAME}&apos;s OK</h2>
          <p className="muted" style={{ margin: 0 }}>
            {hold.reason === "health"
              ? `Because of your health or injury answers, ${COACH_NAME} is checking self-guided is safe and right for you.`
              : `${COACH_NAME} is checking your answers so your plan fits you.`}{" "}
            Once {HE}&apos;s confirmed, you&apos;ll get a message here and can start your free days. Nothing is charged until then.
          </p>
        </div>
      ) : pending ? (
        <div className="card">
          <h2>What happens next</h2>
          <p className="muted" style={{ margin: 0 }}>
            {COACH_NAME} reads your answers and builds your first training and nutrition plan. You&apos;ll get a message here when it&apos;s ready, usually within 2 working days.
          </p>
        </div>
      ) : null}

      {nudge ? <UpgradeCard kind={nudge} readOnly={readOnly} /> : null}
      {showRoadmap ? <RoadmapCard spans={roadmap!.spans} milestones={roadmap!.milestones} latestKg={roadmap!.latestKg} /> : null}
      {on("goal") && countdown ? <CountdownCard days={goalDays!} title={countdown.title} sub={countdown.sub} /> : null}
      {h.weighIns === "daily" ? <WeighInCard date={today} logs={h.weights} unit={h.weightUnit} readOnly={readOnly} /> : null}
      {sg?.started && on("streaks") ? <StreakCard weigh={sg.weigh} food={sg.food} today={today} /> : null}
      {showPrep && prep ? <PrepCard done={prep.done} total={prep.total} next={prep.next} /> : null}
      {!f.food ? null : on("food") && holidayFood === "simple" ? (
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
      {!pending && f.train ? <TrainDaysAskCard supabase={supabase} clientId={user.id} tz={profile.time_zone} status={profile.status} readOnly={readOnly} /> : null}
      {f.train && on("workout") && (h.workout.hasProgramme || !pending) ? <WorkoutCard workout={holidayRest ? null : h.workout.today} done={h.workout.done} restDay={holidayRest || h.workout.restDay} sport={holidayRest ? null : h.workout.sport} /> : null}
      {on("tiles") ? (() => {
        const check = sg ? <SelfCheckinTile next={sg.next} week1={sg.week1} today={today} /> : f.checkins ? <CheckinTile state={h.checkin.state} day={h.checkin.day} inDays={h.checkin.inDays} pausedUntil={away ? holiday!.ends_on : null} /> : null;
        // No step target on their plan, so no steps on Home (Adam, 30 Nov): just the check-in.
        const steps = f.steps && h.steps.target ? <StepsTile date={today} steps={h.steps.today} target={h.steps.target} readOnly={readOnly} /> : null;
        return steps && check ? (
          <div className="home-tiles">
            {steps}
            {check}
          </div>
        ) : (
          steps ?? check
        );
      })() : null}
      {on("daily") && f.daily && (selfGuided || f.checkins) && daily ? (
        <DailyCheckinCard date={today} entry={daily.entry} days={daily.days} checkinToday={selfGuided ? !!sg && sg.next <= today : h.checkin.state === "due" && h.checkin.inDays === 0} readOnly={readOnly} />
      ) : null}
      {on("water") && f.water ? <WaterCard date={today} ml={h.water.ml} target={h.water.target} peak={inPeak} readOnly={readOnly} /> : null}
      {on("habits") && f.habits ? <HabitsToday date={today} habits={h.habits.pinned} values={h.habits.values} total={h.habits.all.length} readOnly={readOnly} /> : null}
      {on("supps") && f.supps ? <SupplementsToday date={today} items={suppsToday} values={h.habits.values} readOnly={readOnly} /> : null}
      {on("week") && (f.train || f.food) ? <WeekCard days={h.week} todayIndex={h.todayIndex} /> : null}

      {sg?.breakUntil && sg.breakUntil > today ? (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>On a maintenance fortnight until {shortDate(sg.breakUntil)}.</p>
        </div>
      ) : null}

      <EditHome choices={h.choices} variant="wide" readOnly={readOnly} selfGuided={selfGuided} hidden={offCards} />

      {!pending ? (
        <div className="qlinks">
          {f.photos ? (
            <Link href="/app/progress">
              {Icon.camera}
              Progress photos
            </Link>
          ) : null}
          {vault?.folders.length ? (
            <Link href="/app/vault">
              {Icon.vault}
              Vault{vaultNew ? <span className="chip pink" style={{ marginLeft: "auto", padding: "1px 8px" }}>{vaultNew} new</span> : null}
            </Link>
          ) : null}
          {holiday ? null : (
            <Link href="/app/holiday">
              {Icon.sun}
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

/** Self-guided check-ins: every 2 weeks, and the app updates their targets straight away. */
function SelfCheckinTile({ next, week1, today }: { next: string; week1: boolean; today: string }) {
  const due = next <= today;
  const days = Math.round((+new Date(`${next}T12:00:00Z`) - +new Date(`${today}T12:00:00Z`)) / 86_400_000);
  return (
    <Link href="/app/checkin" className={`card home-tile${due ? " home-hot" : ""}`}>
      <span className="eyebrow">Check-in</span>
      <span className="home-big" style={{ fontSize: 30 }}>
        {due ? "Today" : shortDate(next)}
      </span>
      <span className="small muted">
        {week1 ? (due ? "Your week 1 check-in: tweak anything in your plan" : `Week 1 check-in in ${days} day${days === 1 ? "" : "s"}`) : due ? "Your targets update straight after" : `Next review in ${days} day${days === 1 ? "" : "s"}`}
      </span>
      <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
        {due ? "Start ›" : "Check in any time ›"}
      </span>
    </Link>
  );
}
