import Link from "next/link";
import { payNow } from "@/app/actions/payments";
import { getBrand } from "@/lib/brand-server";
import { PlayNote } from "@/components/PlayNote";
import type { PayState } from "@/lib/payments";

type Blocked = Extract<PayState, { state: "blocked" }>;

const text = (COACH_NAME: string): Record<Blocked["reason"], string> => ({
  failed: "Your last payment didn't go through, so your plan is paused for now. Pay now and everything comes straight back, just as you left it.",
  ended: "Your coaching isn't paid at the moment, so your plan is paused for now. Pay and everything comes straight back, just as you left it.",
  unpaid: "Your coaching hasn't been paid yet, so your plan is paused for now. Pay and everything opens up straight away.",
  bank: "Your bank transfer hasn't come through yet, so your plan is paused for now. Once it's paid, everything comes straight back.",
  paused: `${COACH_NAME} has paused your plan for now. Get in touch and we'll get you sorted.`,
});

/** What a coached client sees on Home when their plan is paused for payment (0068). Pay, or get help. */
export async function PaymentBlocked({ state, first, readOnly }: { state: Blocked; first: string; readOnly: boolean }) {
  const { COACH_NAME, SITE_DOMAIN } = await getBrand();
  return (
    <>
      <span className="eyebrow">Hi {first}</span>
      <h1>
        Your plan<span>is paused</span>
      </h1>
      <div className="card">
        <p style={{ margin: 0 }}>{text(COACH_NAME)[state.reason]}</p>
        {readOnly || state.reason === "paused" ? null : (
          <PlayNote card={false}>
            To pay, visit <b>{SITE_DOMAIN}</b> in your browser and sign in.
          </PlayNote>
        )}
        <div className="no-play" style={{ display: "contents" }}>
        {readOnly ? null : state.reason === "failed" ? (
          <form action={payNow}>
            <button className="btn primary block">Pay now</button>
          </form>
        ) : state.reason === "ended" || state.reason === "unpaid" ? (
          <Link href="/app/pay" className="btn primary block">
            Pay now
          </Link>
        ) : state.reason === "bank" ? (
          <Link href="/app/pay" className="btn block">
            Payment details
          </Link>
        ) : null}
        </div>
        <span className="muted small">Nothing you&apos;ve logged is lost.</span>
      </div>
      <Link
        href="/app/help/contact"
        className="card row"
        style={{
          justifyContent: "space-between",
          textDecoration: "none",
          color: "var(--fg)",
        }}
      >
        <span>
          <b>Message {COACH_NAME}</b>
          <br />
          <span className="muted small">Card being replaced, or need a bit more time? Just say.</span>
        </span>
        <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>›</span>
      </Link>
      <Link
        href="/app/help"
        className="card row"
        style={{
          justifyContent: "space-between",
          textDecoration: "none",
          color: "var(--fg)",
        }}
      >
        <span>
          <b>Help centre</b>
          <br />
          <span className="muted small">Answers to common questions</span>
        </span>
        <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>›</span>
      </Link>
    </>
  );
}
