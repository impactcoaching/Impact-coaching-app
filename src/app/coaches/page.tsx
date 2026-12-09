import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { getBrand } from "@/lib/brand-server";
import { CLIENT_BANDS, COACH_OFFER as O } from "@/lib/coach-offer";
import { sendCoachEnquiry } from "@/app/actions/coach-enquiry";
import { EnquiryButton } from "./EnquiryButton";

export const metadata: Metadata = {
  title: "For coaches | Impact Coaching",
  description: "Your own branded coaching app, built by a prep coach. 5 founding spots, first month free.",
};

const POINTS = [
  { h: "Prep, done properly", p: "Peak week, posing by federation and class, and a show-day plan. All set by you." },
  { h: "See every set", p: "Clients film a set. You watch it next to last week's and reply in seconds. Intensifiers sit beside the set." },
  { h: "Your brand, not ours", p: "Your name, colours and logo on the client's phone. They only ever see you." },
];

const ALSO = [
  "Check-ins with scores, photos and video replies",
  "Meal plans in grams, food logging and a barcode scanner",
  "640 exercises with how-to guides and video demos",
  "Client programmes on the days they train",
  "Tasks, Vault and client roadmaps for you",
  "Plans as tidy PDFs, one tap",
];

const errors = (CONTACT_EMAIL: string): Record<string, string> => ({
  form: "Please add your name, a working email and how many clients you have.",
  save: `That didn't send. Please email ${CONTACT_EMAIL} instead and I'll come back to you.`,
});

// Impact only: the page that interested coaches land on from DMs and Instagram. The form puts the enquiry on
// the coach's Tasks list (and emails it when Resend is set up). No payment here: that's agreed on the call.
export default async function CoachesPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { CONTACT_EMAIL, IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) notFound();
  const { sent, error } = await searchParams;
  const err = errors(CONTACT_EMAIL)[error ?? ""];

  return (
    <main className="narrow">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="FOR COACHES" />
        <Link href="/login" className="small">
          Sign in
        </Link>
      </div>
      <span className="eyebrow" style={{ marginTop: 16 }}>
        For coaches who prep people
      </span>
      <h1>
        Your own coaching app.<span>Your name on it.</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        Built by a prep coach, for coaches who actually prep people. I&apos;m taking {O.spots} founding coaches.
      </p>
      <a href="#ask" className="btn primary block">
        Book a 20 minute look
      </a>
      <Link href="/coaches/start" className="btn block no-play">
        Or start your free month now
      </Link>

      <div className="stack" style={{ gap: 10 }}>
        {POINTS.map((x) => (
          <div key={x.h} className="card stack" style={{ gap: 4 }}>
            <b>{x.h}</b>
            <span className="muted small">{x.p}</span>
          </div>
        ))}
      </div>

      <div className="card stack" style={{ gap: 6 }}>
        <span className="eyebrow">Also in the app</span>
        <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
          {ALSO.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>

      <div className="card stack" style={{ gap: 8, borderColor: "var(--pink)" }}>
        <span className="eyebrow">Founding coach offer</span>
        <div className="row" style={{ alignItems: "baseline", gap: 8 }}>
          <b style={{ fontFamily: "var(--display)", fontStyle: "italic", fontWeight: 900, fontSize: 40, lineHeight: 1 }}>NZ${O.monthlyNzd}</b>
          <span className="muted small">a month ({O.approx})</span>
        </div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
          <li>First month free, so you can try it with your own clients</li>
          <li>Your price stays locked for as long as you stay</li>
          <li>I set it up with you and we add your first {O.clientsSetUp} clients together</li>
          <li>Cancel any time</li>
        </ul>
        <span className="muted small">Only {O.spots} spots, because I look after each coach myself.</span>
      </div>

      <section id="ask" className="stack" style={{ gap: 12, scrollMarginTop: 16 }}>
        <h2 style={{ margin: 0 }}>Book a 20 minute look</h2>
        {sent ? (
          <p className="alert ok small" style={{ margin: 0 }}>
            Thanks, that&apos;s with me. I&apos;ll email you within 2 working days to find a time that suits.
          </p>
        ) : (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Tell me a bit about you and I&apos;ll email you to find a time. No card, no pressure.
            </p>
            {err ? (
              <p className="alert error small" style={{ margin: 0 }}>
                {err}
              </p>
            ) : null}
            <form action={sendCoachEnquiry} className="stack" style={{ gap: 12 }}>
              <label className="field">
                Your name
                <input className="ctl" name="name" autoComplete="name" maxLength={80} required />
              </label>
              <label className="field">
                Email
                <input className="ctl" name="email" type="email" autoComplete="email" maxLength={160} required />
              </label>
              <label className="field">
                Instagram <span className="hint">optional</span>
                <input className="ctl" name="instagram" maxLength={60} placeholder="@yourcoaching" autoCapitalize="none" />
              </label>
              <label className="field">
                How many clients do you coach?
                <select className="ctl" name="clients" required defaultValue="">
                  <option value="" disabled>
                    Pick one
                  </option>
                  {CLIENT_BANDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                What do you use now? <span className="hint">optional</span>
                <input className="ctl" name="current" maxLength={120} placeholder="An app, spreadsheets, WhatsApp..." />
              </label>
              <label className="field">
                Anything else? <span className="hint">optional</span>
                <textarea className="ctl" name="note" maxLength={1000} rows={3} placeholder="How many are competing, which federations, what bugs you most" />
              </label>
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
              <EnquiryButton />
            </form>
          </>
        )}
      </section>

      <p className="small muted" style={{ margin: 0 }}>
        I&apos;ll only use your details to talk to you about the app. See the <Link href="/privacy">privacy policy</Link>. Questions? Email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </main>
  );
}
