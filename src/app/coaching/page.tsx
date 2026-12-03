import type { Metadata } from "next";
import Link from "next/link";
import { PlayNote } from "@/components/PlayNote";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { PLANS, TRIAL_DAYS, TRIAL_INCLUDES, bookingUrl, tenPercentOff } from "@/lib/trial";
import { SELF_GUIDED } from "@/lib/self-guided";
import { BRAND_NAME, COACH_NAME, IS_IMPACT, SITE_DOMAIN } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Coaching with ${COACH_NAME} | ${BRAND_NAME}`,
  description: `Training, nutrition and habits, planned by ${COACH_NAME} and adjusted every week. Try the app free for 14 days.`,
};

export default function CoachingPage() {
  if (!IS_IMPACT) notFound(); // Impact only: prices, self-guided terms and the HubFit move guide
  const book = bookingUrl();
  return (
    <main className="narrow">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="COACHING" />
        <Link href="/login" className="small">
          Sign in
        </Link>
      </div>
      <PlayNote>
        Coaching options and prices are on our website. Visit <b>{SITE_DOMAIN}/coaching</b> in your browser. Already a client? Sign in at the top.
      </PlayNote>
      <div className="no-play" style={{ display: "contents" }}>
      <span className="eyebrow">Coaching with {COACH_NAME}</span>
      <h1>
        Coaching built
        <span>around you</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        Training, nutrition and habits, planned by me and adjusted every week. Try the app free for {TRIAL_DAYS} days first and see how it feels.
      </p>
      <Link href="/join?start=trial" className="btn primary block">
        Try it free for {TRIAL_DAYS} days
      </Link>
      <p className="small muted" style={{ margin: "-8px 0 0", textAlign: "center" }}>
        No payment details needed.
      </p>

      <div className="card">
        <h2>In your free trial</h2>
        <ul className="ticks">
          {TRIAL_INCLUDES.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>

      <h2>Coaching options</h2>
      {PLANS.map((p, i) => (
        <div key={p.key} className={`card plan${i === 0 ? " plan-main" : ""}`}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h3>{p.name}</h3>
            <span>
              <b className="num">£{p.monthly}</b>
              <span className="muted small"> / month</span>
            </span>
          </div>
          <span className="muted small">Or £{tenPercentOff(p.monthly) * 3} for 3 months up front (£{tenPercentOff(p.monthly)} a month). Overseas: {p.approx} a month.</span>
          <ul className="ticks">
            {p.includes.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ))}

      <div className="card plan">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h3>{SELF_GUIDED.name}</h3>
          <span>
            <b className="num">£{SELF_GUIDED.monthly}</b>
            <span className="muted small"> / month</span>
          </span>
        </div>
        <span className="muted small">Every plan is written by me, not a robot. You just get less of me. Paid by card, cancel any time.</span>
        <ul className="ticks">
          {SELF_GUIDED.includes.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <span className="muted small">{SELF_GUIDED.excludes}</span>
        <Link href="/join?start=self" className="btn block">
          Try {SELF_GUIDED.freeDays} days free
        </Link>
      </div>

      <div className="offer">
        <b>10%</b>
        <span>Join when your trial ends and save 10% on your first month, or pay 3 months up front and save 10% every month. One discount per client.</span>
      </div>

      <p className="small muted" style={{ margin: 0 }}>
        Coaching is paid by bank transfer in pounds. Not sure which fits?{" "}
        {book ? (
          <a href={book} target="_blank" rel="noopener">
            Book a free 15 minute call
          </a>
        ) : (
          <Link href="/join?start=trial">Start a trial and message me</Link>
        )}{" "}
        and we&apos;ll work it out together.
      </p>
      <p className="small muted" style={{ margin: 0 }}>
        Already sure? <Link href="/join?start=apply">Apply for coaching</Link>. If you don&apos;t join after a trial, your account and data are deleted 30 days after it ends. See the <Link href="/privacy">privacy policy</Link>.
      </p>
      </div>
    </main>
  );
}
