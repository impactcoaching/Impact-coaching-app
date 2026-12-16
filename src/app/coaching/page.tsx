import type { Metadata } from "next";
import Link from "next/link";
import { AccountLinks } from "@/components/AccountLinks";
import { PlayNote } from "@/components/PlayNote";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { PLANS, TRIAL_DAYS, TRIAL_OPEN, bookingUrl, tenPercentOff } from "@/lib/trial";
import { SELF_GUIDED } from "@/lib/self-guided";
import { RESULTS } from "@/lib/results";
import { getBrand } from "@/lib/brand-server";
import { approxText, ratesFrom } from "@/lib/fx";
import { OptionPicker, type PickPlan } from "./OptionPicker";

export async function generateMetadata(): Promise<Metadata> {
  const { BRAND_NAME, COACH_NAME } = await getBrand();
  return {
    title: `Coaching with ${COACH_NAME} | ${BRAND_NAME}`,
    description: `Training, food and habits, with plans written by ${COACH_NAME}. Two quick questions to find the right option.`,
  };
}

// The link-in-bio page. impactcoachingapp.com/ig lands here with ?from=ig, and that tag rides along to sign-up
// so the coach can see which clients came from Instagram.
export default async function CoachingPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { COACH_NAME, CONTACT_EMAIL, IS_IMPACT, SITE_DOMAIN } = await getBrand();
  if (!IS_IMPACT) notFound(); // Impact only: prices, self-guided terms and the HubFit move guide
  const { from } = await searchParams;
  const tag = from === "ig" ? "&from=ig" : "";
  const book = bookingUrl();
  const [lifestyle, prep] = PLANS;
  const rates = await ratesFrom("GBP");
  const approx = (m: number) => approxText(m, rates, ["NZD", "AUD", "USD"]);
  const upfront = (m: number) => `Bank transfer, or £${tenPercentOff(m) * 3} for 3 months up front (£${tenPercentOff(m)} a month).`;

  const plans: PickPlan[] = [
    { key: "prep", name: prep.name, monthly: prep.monthly, line: "Show booked? Me in your corner all the way to stage.", pay: upfront(prep.monthly), ticks: prep.includes, note: `Overseas: ${approx(prep.monthly)} a month.` },
    { key: "lifestyle", name: lifestyle.name, monthly: lifestyle.monthly, line: "Your own plan, weekly check-ins and video replies from me.", pay: upfront(lifestyle.monthly), ticks: lifestyle.includes, note: `Overseas: ${approx(lifestyle.monthly)} a month.` },
    { key: "self", name: SELF_GUIDED.name, monthly: SELF_GUIDED.monthly, line: "My programmes and the full app, no one-to-one time.", pay: "Paid by card, cancel any time.", ticks: SELF_GUIDED.includes, note: SELF_GUIDED.excludes },
  ];

  return (
    <main className="narrow">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="COACHING" />
        <AccountLinks className="small">
          <Link href="/login" className="small">
            Sign in
          </Link>
        </AccountLinks>
      </div>
      <PlayNote>
        Coaching options and prices are on our website. Visit <b>{SITE_DOMAIN}/coaching</b> in your browser. Already a client? Sign in at the top.
      </PlayNote>
      <div className="no-play" style={{ display: "contents" }}>
      <span className="eyebrow" style={{ marginTop: 16 }}>
        Online coaching with {COACH_NAME}
      </span>
      <h1>
        Plans written by {COACH_NAME}.<span>Experience passed on.</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        Training, food and habits for women and men, on stage or off. Two quick questions and I&apos;ll point you to the right option.
      </p>

      {RESULTS.length ? (
        <div className="results-strip">
          {RESULTS.map((r) => (
            <figure key={r.photo}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.photo} alt={`${r.name}'s progress`} loading="lazy" />
              <figcaption className="small muted">
                <b style={{ color: "var(--fg)" }}>{r.name}</b> {r.line}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}

      <OptionPicker plans={plans} coach={COACH_NAME} trialDays={TRIAL_DAYS} trialOpen={TRIAL_OPEN} selfDays={SELF_GUIDED.freeDays} from={tag} />

      <div className="stack small muted" style={{ gap: 6 }}>
        <span>
          Prefer a chat first?{" "}
          {book ? (
            <a href={book} target="_blank" rel="noopener">
              Book a free 15 minute call
            </a>
          ) : (
            <a href={`mailto:${CONTACT_EMAIL}`}>Email me</a>
          )}
        </span>
        <span>
          Already coached by me on HubFit? <Link href="/start">Move across here</Link>
        </span>
      </div>

      <div className="offer">
        <b>10%</b>
        <span>
          {TRIAL_OPEN ? "Join coaching when your trial ends and save 10% on your first month, or pay 3 months up front and save 10% every month. One discount per client." : "Pay 3 months up front and save 10% every month."}
        </span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Coaching is paid by bank transfer in pounds.{TRIAL_OPEN ? " If you don't join after a trial, your account and data are deleted 30 days after it ends." : ""} See the{" "}
        <Link href="/privacy">privacy policy</Link>.
      </p>
      </div>
    </main>
  );
}
