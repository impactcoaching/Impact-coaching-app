import Link from "next/link";
import { PlayNote } from "@/components/PlayNote";
import { Brand } from "@/components/Brand";
import { BrandLogo } from "@/components/BrandLogo";
import { AuthForm } from "@/components/AuthForm";
import { join } from "@/app/actions/auth";
import { TRIAL_DAYS, TRIAL_OPEN } from "@/lib/trial";
import { SELF_GUIDED } from "@/lib/self-guided";
import { getBrand } from "@/lib/brand-server";

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ start?: string; from?: string; offer?: string }> }) {
  const { COACH_NAME, HIM, IS_IMPACT, SITE_DOMAIN } = await getBrand();
  const { start, from, offer: offerRaw } = await searchParams;
  // From a fixed-term package's join page (0077): they apply, then pay for their spot after the questions.
  const offer = offerRaw && /^[a-z0-9][a-z0-9-]{1,39}$/.test(offerRaw) ? offerRaw : null;
  // Came from the Instagram bio link (/ig): keep the tag through to the account, so the coach can see it.
  const tag = from === "ig" ? "&from=ig" : "";
  // A copy of the app for another coach has no free trial or self-guided tier: everyone applies.
  // Free trials are closed to new sign-ups, so old trial links go to Apply.
  const choice = !IS_IMPACT || offer ? "apply" : start === "trial" ? (TRIAL_OPEN ? "trial" : "apply") : start === "apply" || start === "self" ? start : null;

  if (!choice) {
    return (
      <main className="narrow">
        <Brand sub="COACHING" text />
        <BrandLogo />
        <span className="eyebrow">Welcome</span>
        <h1>
          How would you
          <span>like to start?</span>
        </h1>
        {TRIAL_OPEN ? (
          <Link href={`/join?start=trial${tag}`} className="card door door-main">
            <h2>Try it free for {TRIAL_DAYS} days</h2>
            <span className="muted">Start straight away with food logging, workouts written for you by {COACH_NAME}, and a check-in reply from {HIM}.</span>
            <span className="door-go">Start my free trial ›</span>
          </Link>
        ) : null}
        <Link href={`/join?start=apply${tag}`} className={TRIAL_OPEN ? "card door" : "card door door-main"}>
          <h2>Apply for coaching</h2>
          <span className="muted">Ready to go? {COACH_NAME} reads your answers and builds your plan, usually within 2 working days.</span>
          <span className="door-go">Apply ›</span>
        </Link>
        <Link href={`/join?start=self${tag}`} className="card door no-play">
          <h2>Self-guided, £{SELF_GUIDED.monthly} a month</h2>
          <span className="muted">My programming and the full app, with calories, steps and cardio that adjust from your check-ins. No one-to-one time with me. {SELF_GUIDED.freeDays} days free.</span>
          <span className="door-go">Go self-guided ›</span>
        </Link>
        <div className="card small">
          <b>
            <span className="no-play">{TRIAL_OPEN ? "All three start" : "Both start"}</span>
            <span className="play-only">{TRIAL_OPEN ? "Both start" : "It starts"}</span> with the same 7 quick steps
          </b>
          <span className="muted">
            About you, your goals, your gym, a few health questions to keep you safe, and your consent. <span className="no-play"><Link href={tag ? "/coaching?from=ig" : "/coaching"}>See what&apos;s included and the prices</Link>.</span>
          </span>
        </div>
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
      </main>
    );
  }

  const trial = choice === "trial";
  const self = choice === "self";
  return (
    <main className="narrow">
      <Brand sub="COACHING" text />
      <BrandLogo />
      {offer ? (
        <Link href={`/offer/${offer}`} className="small">
          ← Back
        </Link>
      ) : IS_IMPACT ? (
        <Link href={tag ? "/join?from=ig" : "/join"} className="small">
          ← Back
        </Link>
      ) : null}
      <h1>
        {trial ? "Your free trial" : self ? "Self-guided" : "Let's get"}
        <span>{trial ? `${TRIAL_DAYS} days, on us` : self ? `${SELF_GUIDED.freeDays} days free` : "started"}</span>
      </h1>
      <p className="muted">
        {self
          ? `Create your account, then answer a few questions so the app can pick the right programme and nutrition plan for you. It takes about 10 minutes. You'll add your card at the end, and nothing is taken for ${SELF_GUIDED.freeDays} days.`
          : trial
          ? `Create your account, then answer a few questions so ${COACH_NAME} can write your trial workouts around you. It takes about 10 minutes. No payment details needed.`
          : offer
          ? `Create your account, then answer a few questions so ${COACH_NAME} can build your plan around you. It takes about 10 minutes. You'll pay for your spot at the end.`
          : `Create your account, then answer a few questions so ${COACH_NAME} can build your plan around you. It takes about 10 minutes.`}
      </p>
      {self ? <PlayNote>Self-guided is joined on our website. Visit <b>{SITE_DOMAIN}</b> in your browser, then sign in here with the same email.</PlayNote> : null}
      <div className={self ? "card no-play" : "card"}>
        <AuthForm
          action={join}
          submit="Create my account"
          hidden={{ start: choice, ...(from === "ig" ? { from: "ig" } : {}), ...(offer ? { offer } : {}) }}
          fields={[
            { name: "full_name", label: "Your name", autoComplete: "name" },
            { name: "email", label: "Email", type: "email", autoComplete: "email" },
            { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters." },
          ]}
        />
        <p className="small muted" style={{ margin: 0 }}>
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          See how we look after your data in our <Link href="/privacy">privacy policy</Link>.
        </p>
      </div>
    </main>
  );
}
