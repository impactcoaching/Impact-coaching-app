import { loadHome } from "@/lib/home-server";
import { TrainDaysAskCard } from "@/components/TrainDaysAskCard";
import { WeighInCard } from "@/components/home/WeighInCard";
import { WaterCard } from "@/components/home/WaterCard";
import { HabitsToday } from "@/components/home/HabitsToday";
import Link from "next/link";
import { PlayNote } from "@/components/PlayNote";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@/lib/auth";
import { PLANS, TRIAL_DAYS, bookingUrl, deleteDate, longDate, noteFor, tenPercentOff, trialDay, trialOver } from "@/lib/trial";
import { getBrand } from "@/lib/brand-server";
import { loadClientVault } from "@/lib/vault-server";
import { openFormsFor } from "@/lib/forms-server";
import { FormCards } from "@/components/home/FormCards";

async function trialStats(supabase: SupabaseClient, id: string) {
  const [{ count: sessions }, { data: foodDays }, { data: checkins }] = await Promise.all([
    supabase.from("workout_logs").select("id", { count: "exact", head: true }).eq("client_id", id).not("finished_at", "is", null),
    supabase.from("food_logs").select("log_date").eq("client_id", id).limit(1000),
    supabase.from("checkins").select("id, replied_at").eq("client_id", id),
  ]);
  return {
    sessions: sessions ?? 0,
    foodDays: new Set((foodDays ?? []).map((r) => r.log_date)).size,
    checkins: checkins?.length ?? 0,
    replied: (checkins ?? []).some((c) => c.replied_at),
  };
}

async function BookButton({ primary = true, label = "Book a 15 minute call" }: { primary?: boolean; label?: string }) {
  const { COACH_NAME } = await getBrand();
  const url = bookingUrl();
  return url ? (
    <a href={url} target="_blank" rel="noopener" className={`btn block${primary ? " primary" : ""}`}>
      {label}
    </a>
  ) : (
    <Link href="/app/messages" className={`btn block${primary ? " primary" : ""}`}>
      Message {COACH_NAME} to book a call
    </Link>
  );
}

export async function TrialHome({ supabase, profile, welcome, readOnly = false }: { supabase: SupabaseClient; profile: Profile; welcome?: string; readOnly?: boolean }) {
  const { COACH_NAME } = await getBrand();
  if (trialOver(profile)) return <TrialEnd supabase={supabase} profile={profile} />;
  const day = trialDay(profile) ?? 1;
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const [stats, { data: prog }, h, forms] = await Promise.all([
    trialStats(supabase, profile.id),
    supabase.from("programmes").select("id, workouts(id, name, position)").eq("client_id", profile.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    loadHome(supabase as Parameters<typeof loadHome>[0], profile),
    openFormsFor(supabase, profile.id),
  ]);
  const workouts = [...((prog?.workouts as { id: string; name: string; position: number }[] | undefined) ?? [])].sort((a, b) => a.position - b.position);
  const next = workouts.length ? workouts[stats.sessions % workouts.length] : null;
  const note = noteFor(day);
  const vault = await loadClientVault(supabase, profile);

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="eyebrow">Home</span>
        <span className="chip pink">Free trial</span>
      </div>
      <h1>
        Hi {first}
        <span>let&apos;s go</span>
      </h1>
      {welcome === "trial" ? <p className="alert ok">You&apos;re in. Your {TRIAL_DAYS} day trial has started.</p> : null}
      <FormCards forms={forms} coachName={COACH_NAME} />

      <div className="card" style={{ gap: 8 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <b>
            Day {day} of {TRIAL_DAYS}
          </b>
          <span className="muted small">{stats.checkins ? (stats.replied ? `${COACH_NAME} has replied to your check-in` : "Check-in sent") : day >= 7 ? "Check-in day" : `Check-in on day 7`}</span>
        </div>
        <div className="trialbar" aria-hidden="true">
          <i style={{ width: `${Math.round((day / TRIAL_DAYS) * 100)}%` }} />
        </div>
      </div>

      <TrainDaysAskCard supabase={supabase} clientId={profile.id} tz={profile.time_zone} status={profile.status} readOnly={readOnly} />

      <div className="card">
        <span className="eyebrow">{next ? "Next workout" : "Your workouts"}</span>
        {next ? (
          <>
            <h2>{next.name}</h2>
            <span className="muted small">
              {stats.sessions} session{stats.sessions === 1 ? "" : "s"} done so far
            </span>
            <Link href={`/app/train/${next.id}`} className="btn primary block">
              Start workout
            </Link>
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            {COACH_NAME} is writing your workouts around your answers and your gym. You&apos;ll see them here and in Train as soon as they&apos;re ready. Log your food in the meantime.
          </p>
        )}
      </div>

      {h.weighIns === "daily" ? <WeighInCard date={h.today} logs={h.weights} unit={h.weightUnit} readOnly={readOnly} /> : null}
      <WaterCard date={h.today} ml={h.water.ml} target={h.water.target} peak={false} readOnly={readOnly} />
      <HabitsToday date={h.today} habits={h.habits.pinned} values={h.habits.values} total={h.habits.all.length} readOnly={readOnly} />

      <div className="grid2">
        <Link href="/app/food" className="card" style={{ textDecoration: "none", color: "var(--fg)", gap: 4 }}>
          <span className="muted small">Food logged</span>
          <h2 className="num">
            {stats.foodDays} day{stats.foodDays === 1 ? "" : "s"}
          </h2>
          <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
            Log today ›
          </span>
        </Link>
        <Link href="/app/checkin" className="card" style={{ textDecoration: "none", color: "var(--fg)", gap: 4, borderColor: "rgba(var(--pink-rgb), 0.45)" }}>
          <span className="muted small">Check-in</span>
          <h2>{stats.checkins ? (stats.replied ? "Replied" : "Sent") : day >= 7 ? "Today" : `Day 7`}</h2>
          <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
            {COACH_NAME} replies by video ›
          </span>
        </Link>
      </div>

      <div className="card" style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <span className="avatar" aria-hidden="true">
          A
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <b className="small">
            {COACH_NAME} <span className="muted" style={{ fontWeight: 400 }}>· day {note.from}</span>
          </b>
          <span className="small">{note.text}</span>
        </div>
      </div>
      {day >= 10 ? <BookButton /> : null}
      {vault.folders.length ? (
        <Link href="/app/vault" className="card" style={{ textDecoration: "none", color: "var(--fg)", gap: 4 }}>
          <span className="eyebrow">Vault</span>
          <b>Guides and videos from {COACH_NAME}</b>
          <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>Open ›</span>
        </Link>
      ) : null}

      <span className="eyebrow no-play" style={{ color: "var(--muted)" }}>
        With coaching
      </span>
      <div className="grid2 no-play">
        <Link href="/app/join-coaching" className="card locked">
          <span className="eyebrow">Locked</span>
          <b>Your own programme</b>
          <span className="muted small">Built around you and your gym</span>
        </Link>
        <Link href="/app/join-coaching" className="card locked">
          <span className="eyebrow">Locked</span>
          <b>Nutrition targets</b>
          <span className="muted small">Calories and macros set by {COACH_NAME}</span>
        </Link>
      </div>
      <Link href="/app/join-coaching" className="small no-play" style={{ textAlign: "center" }}>
        See coaching options and prices ›
      </Link>
    </>
  );
}

export async function TrialEnd({ supabase, profile }: { supabase: SupabaseClient; profile: Profile }) {
  const { COACH_NAME, SITE_DOMAIN } = await getBrand();
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const over = trialOver(profile);
  const stats = await trialStats(supabase, profile.id);
  const gone = deleteDate(profile);
  return (
    <>
      <span className="eyebrow">{over ? `Day ${TRIAL_DAYS} · trial finished` : `Coaching with ${COACH_NAME}`}</span>
      <h1>
        {over ? "Two weeks done." : "Ready for more?"}
        <span>{over ? `Nice work, ${first}` : "here's how it works"}</span>
      </h1>
      <div className="stats3">
        <div>
          <b>{stats.sessions}</b>
          <span className="muted small">sessions</span>
        </div>
        <div>
          <b>{stats.foodDays}</b>
          <span className="muted small">days of food</span>
        </div>
        <div>
          <b>{stats.checkins}</b>
          <span className="muted small">check-in{stats.checkins === 1 ? "" : "s"}</span>
        </div>
      </div>
      <p style={{ margin: 0 }}>That&apos;s a proper start. Imagine it with a plan built around you and a check-in with me every week.</p>

      <PlayNote>
        Want to carry on with me? Coaching options are on our website. Visit <b>{SITE_DOMAIN}/coaching</b> in your browser, and everything you&apos;ve logged comes with you.
      </PlayNote>
      <div className="no-play" style={{ display: "contents" }}>
      <div className="offer">
        <b>10%</b>
        <span>
          <strong>Two ways to save 10%.</strong> Pay monthly and your first month is 10% off. Or pay 3 months up front and every month is 10% off, which saves you three times as much. One discount per client.
        </span>
      </div>

      {PLANS.map((p, i) => (
        <div key={p.key} className={`card plan${i === 0 ? " plan-main" : ""}`}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h2>{p.name}</h2>
            <span>
              <b className="num">£{p.monthly}</b>
              <span className="muted small"> / month</span>
            </span>
          </div>
          <div className="payopts">
            <div>
              <span className="muted">Monthly</span>
              <b>£{tenPercentOff(p.monthly)} first month</b>
              <span className="muted">
                then £{p.monthly} · save £{p.monthly - tenPercentOff(p.monthly)}
              </span>
            </div>
            <div className="best">
              <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>3 months · best value</span>
              <b>£{tenPercentOff(p.monthly) * 3} up front</b>
              <span>
                £{tenPercentOff(p.monthly)} a month · save £{(p.monthly - tenPercentOff(p.monthly)) * 3}
              </span>
            </div>
          </div>
          <ul className="ticks">
            {p.includes.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ))}

      <div className="stack small" style={{ gap: 6 }}>
        <b>How joining works</b>
        <span>1. Have a quick 15 minute call with me</span>
        <span>2. Pay by bank transfer in pounds, monthly or 3 months up front</span>
        <span>3. I build your plan. Everything you&apos;ve logged stays.</span>
      </div>
      <BookButton label="Book my 15 minute call" />
      <Link href="/app/messages" className="btn block">
        I&apos;m ready to join
      </Link>
      </div>
      {over && gone ? (
        <p className="muted small" style={{ margin: 0 }}>
          Not ready yet? That&apos;s fine. Your logs stay here to look back on until {longDate(gone)}, then your account and everything in it is deleted. You can message {COACH_NAME} to delete it sooner.
        </p>
      ) : null}
    </>
  );
}
