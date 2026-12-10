import { PlayNote } from "@/components/PlayNote";
import { getBrand } from "@/lib/brand-server";
import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { todayIn } from "@/lib/nutrition";
import { loadClientPayment } from "@/lib/payments-server";
import { daysBetween, fixedEnds, longDay, money, priceLine, upfrontSaving, type Package } from "@/lib/payments";
import { openCoachingBilling, payNow, startCarryOn, startCoachingCheckout } from "@/app/actions/payments";
import { syncReason } from "@/lib/subscription-sync";

const ERRORS: Record<string, string> = {
  agree: "Please tick the box to say you're happy to start straight away.",
  setup: "Card payments aren't switched on yet. Please try again soon.",
  stripe: "Something went wrong opening the payment page. Please try again.",
};

const addDay = (d: string) => new Date(Date.parse(d + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);

/** A coached client's package: pay for it, see when the next payment is, change card or cancel (0068). */
async function PayPageInner({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    cancelled?: string;
    pending?: string;
    why?: string;
    carry?: string;
  }>;
}) {
  const { COACH_NAME, IS_IMPACT } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const sp = await searchParams;
  const today = todayIn(profile.time_zone);
  const { billing, pkg, sub, state } = await loadClientPayment(supabase, user.id, today);
  const help = (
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
        <span className="muted small">Questions about paying, or need a bit more time?</span>
      </span>
      <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>›</span>
    </Link>
  );
  const top = (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <span className="eyebrow">Your coaching</span>
    </>
  );

  if (state.state === "none" || !billing) {
    return (
      <>
        {top}
        <h1>
          Nothing<span>to pay here</span>
        </h1>
        <p className="muted">There&apos;s nothing to pay in the app at the moment. {COACH_NAME} will let you know if that changes.</p>
        {help}
      </>
    );
  }

  if (state.state === "blocked" && state.reason === "paused") {
    return (
      <>
        {top}
        <h1>
          Your plan<span>is paused</span>
        </h1>
        <p className="muted">{COACH_NAME} has paused your plan for now. Get in touch and we&apos;ll get you sorted.</p>
        {help}
      </>
    );
  }

  if (billing.method === "bank") {
    const late = state.state === "failing" || state.state === "blocked";
    return (
      <>
        {top}
        <h1>
          {pkg?.name ?? "Coaching"}
          <span>by bank transfer</span>
        </h1>
        <div className="card">
          {late ? (
            <p className="alert small" style={{ margin: 0 }}>
              Your next payment is due.{" "}
              {state.state === "failing"
                ? `Pay by bank transfer as usual before ${longDay(state.pauseOn)} to keep your plan open.`
                : "Your plan is paused until it's paid. It all comes straight back once it is."}
            </p>
          ) : (
            <p style={{ margin: 0 }}>{billing.paid_until ? `You're paid up to ${longDay(billing.paid_until)}.` : "You pay by bank transfer."}</p>
          )}
          {pkg ? <span className="muted small">{priceLine(pkg, "monthly")}</span> : null}
        </div>
        {help}
      </>
    );
  }

  // A fixed-term package (0077), not yet carried on to a monthly one.
  if (pkg?.kind === "fixed" && !(sub && ["active", "trialing"].includes(sub.status))) {
    const ends = billing.paid_until ?? fixedEnds(pkg);
    const terms = (
      <span>
        I understand that if I cancel within 14 days I pay for the coaching I&apos;ve had up to then
        {IS_IMPACT ? (
          <>
            , and I agree to the{" "}
            <Link href="/terms#coaching" target="_blank">
              coaching terms
            </Link>
          </>
        ) : null}
        .
      </span>
    );
    if (!billing.paid_until) {
      return (
        <>
          {top}
          <h1>
            {pkg.name}
            <span>{priceLine(pkg, "monthly")}</span>
          </h1>
          {pkg.description ? <p className="muted">{pkg.description}</p> : null}
          <div className="card small">
            <span>
              <b>Starts</b> {longDay(pkg.starts_on)}
              {ends ? (
                <>
                  {" "}
                  · <b>ends</b> {longDay(ends)}
                </>
              ) : null}
            </span>
            {billing.pay_by ? <span className="muted">Your spot is held until {longDay(billing.pay_by)}.</span> : null}
          </div>
          {sp.pending ? (
            <p className="alert small">
              Thanks! Stripe is still confirming your payment. Give it a minute, then pull down to refresh. Don&apos;t pay again, or you could pay twice.
            </p>
          ) : null}
          {sp.cancelled ? <p className="alert small">No problem, nothing was taken.</p> : null}
          {state.state === "blocked" && !sp.pending ? <p className="alert small">The time to pay for this spot has passed. Message {COACH_NAME} and we&apos;ll see if there&apos;s still room.</p> : null}
          {sp.error && ERRORS[sp.error] ? (
            <p className="alert error" role="alert">
              {ERRORS[sp.error]}
            </p>
          ) : null}
          {readOnly || state.state === "blocked" ? null : (
            <form action={startCoachingCheckout} className="stack" id="start">
              {pkg.prize_consent ? (
                <label className="check">
                  <input type="checkbox" name="prize" />
                  <span>Count me in for the best transformation prize. {COACH_NAME} will ask me again before any photo of mine goes on social media.</span>
                </label>
              ) : null}
              <label className="check">
                <input type="checkbox" name="agree" required />
                {terms}
              </label>
              <button className="btn primary block">Pay {money(pkg.fixed_amount ?? 0, pkg.currency)} by card</button>
              <span className="muted small" style={{ textAlign: "center" }}>
                One payment on Stripe&apos;s secure page. Card details never touch this app.
              </span>
            </form>
          )}
          {help}
        </>
      );
    }
    // Paid: when it runs, and the packages to carry on with.
    const { data: nextRaw } = await supabase.from("packages").select("*").eq("kind", "ongoing").eq("active", true).order("sort").order("created_at");
    const next = (nextRaw ?? []) as Package[];
    const late = state.state === "failing" || state.state === "blocked";
    return (
      <>
        {top}
        <h1>
          {pkg.name}
          <span>paid</span>
        </h1>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <b>Status</b>
            <span className="chip pink">{late ? "Finished" : "Paid"}</span>
          </div>
          <p className="small" style={{ margin: 0 }}>
            {late
              ? state.state === "failing"
                ? `Your ${pkg.weeks} weeks have finished. Your plan stays open until ${longDay(state.pauseOn)} so you can carry on below.`
                : `Your ${pkg.weeks} weeks have finished, so your plan is paused. Carry on below and it all comes straight back.`
              : `${longDay(pkg.starts_on)} to ${longDay(ends)}.`}
          </p>
        </div>
        {next.length ? (
          <div className="card" id="carry">
            <h2>Keep it going</h2>
            <span className="muted small">
              {late ? "Pick one and you're back in straight away." : `Pick one and your first monthly payment is on ${longDay(ends ? addDay(ends) : null)}, the day after your block ends. Nothing is taken before then.`}
            </span>
            {sp.cancelled && sp.carry ? <p className="alert small">No problem, nothing was taken.</p> : null}
            {sp.error === "agree" ? (
              <p className="alert error" role="alert">
                {ERRORS.agree}
              </p>
            ) : null}
            {readOnly ? null : (
              <form action={startCarryOn} className="stack">
                <div className="choices">
                  {next.map((n, i) => (
                    <label className="choice" key={n.id}>
                      <input type="radio" name="package" value={n.id} defaultChecked={i === 0} />
                      <b>{n.name}</b>
                      <span className="num" style={{ fontSize: 22 }}>
                        {money(n.monthly_amount ?? 0, n.currency)}
                      </span>
                      <small>a month · cancel any time</small>
                    </label>
                  ))}
                </div>
                <label className="check">
                  <input type="checkbox" name="agree" required />
                  {terms}
                </label>
                <button className="btn primary block">Carry on</button>
              </form>
            )}
          </div>
        ) : null}
        {help}
      </>
    );
  }

  const paying = state.state === "ok" && sub;
  const failing = sub && ["past_due", "unpaid"].includes(sub.status) && (state.state === "failing" || state.state === "blocked");
  if ((paying || failing) && sub) {
    const p = sub.package_id === pkg?.id ? pkg : null;
    const choice = sub.choice === "upfront" ? "upfront" : "monthly";
    return (
      <>
        {top}
        <h1>
          {p?.name ?? "Coaching"}
          <span>{p ? priceLine(p, choice) : "paid by card"}</span>
        </h1>
        <div className="card">
          {failing ? (
            <>
              <p className="alert small" style={{ margin: 0 }}>
                Your last payment didn&apos;t go through.{" "}
                {state.state === "failing"
                  ? `Pay it before ${longDay(state.pauseOn)} to keep your plan open.`
                  : "Your plan is paused until it's paid. It all comes straight back once it is."}
              </p>
              {!readOnly ? (
                <form action={payNow}>
                  <button className="btn primary block">Pay now</button>
                </form>
              ) : null}
            </>
          ) : (
            <>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <b>Status</b>
                <span className="chip pink">{sub.cancel_at_period_end ? "Cancelled" : "Paid"}</span>
              </div>
              {sub.current_period_end ? (
                <p className="small" style={{ margin: 0 }}>
                  {sub.cancel_at_period_end
                    ? `Your coaching ends on ${longDay(sub.current_period_end)}.`
                    : `Next payment ${p ? `of ${money(choice === "upfront" && p.upfront_amount ? p.upfront_amount : (p.monthly_amount ?? 0), p.currency)} ` : ""}on ${longDay(sub.current_period_end)}.`}
                </p>
              ) : null}
            </>
          )}
          {!readOnly ? (
            <form action={openCoachingBilling}>
              <button className="btn block">Change card, see receipts or cancel</button>
            </form>
          ) : null}
          <span className="muted small">Opens Stripe&apos;s secure billing page. Card details are never stored in this app.</span>
        </div>
        {help}
      </>
    );
  }

  // Not paying yet (new, or their payment ended): pick monthly or upfront.
  if (!pkg) {
    return (
      <>
        {top}
        <h1>
          Almost<span>there</span>
        </h1>
        <p className="muted">{COACH_NAME} is setting up your package. It&apos;ll show here once it&apos;s ready.</p>
        {help}
      </>
    );
  }
  const save = upfrontSaving(pkg);
  const ended = state.state === "failing" || state.state === "blocked";
  return (
    <>
      {top}
      <h1>
        {pkg.name}
        <span>{priceLine(pkg, "monthly")}</span>
      </h1>
      {pkg.description ? <p className="muted">{pkg.description}</p> : null}
      {sp.pending ? (
        <p className="alert small">
          Thanks! Stripe is still confirming your payment. Give it a minute, then pull down to refresh. Don&apos;t pay again, or you could pay twice.
          {sp.why ? (
            <span className="muted" style={{ display: "block", marginTop: 6, fontSize: 12 }}>
              Details for {COACH_NAME}: {syncReason(sp.why)}
            </span>
          ) : null}
        </p>
      ) : null}
      {sp.cancelled ? <p className="alert small">No problem, nothing was taken.</p> : null}
      {ended && !sp.pending ? (
        <p className="alert small">
          {state.state === "blocked"
            ? "Your plan is paused until your coaching is paid. It all comes straight back once it is."
            : `Your coaching needs paying before ${longDay(state.pauseOn)} to keep your plan open.`}
        </p>
      ) : state.state === "due" && state.payBy ? (
        <p className="muted small">
          {daysBetween(today, state.payBy) <= 0 ? "Please pay today to keep your plan open." : `Please pay by ${longDay(state.payBy)} to keep your plan open.`}
        </p>
      ) : null}
      {sp.error && ERRORS[sp.error] ? (
        <p className="alert error" role="alert">
          {ERRORS[sp.error]}
        </p>
      ) : null}
      {readOnly ? null : (
        <form action={startCoachingCheckout} className="stack" id="start">
          <div className="choices">
            <label className="choice">
              <input type="radio" name="choice" value="monthly" defaultChecked />
              <b>Monthly</b>
              <span className="num" style={{ fontSize: 22 }}>
                {money(pkg.monthly_amount ?? 0, pkg.currency)}
              </span>
              <small>a month · cancel any time</small>
            </label>
            {pkg.upfront_months && pkg.upfront_amount ? (
              <label className="choice">
                <input type="radio" name="choice" value="upfront" />
                <b>{pkg.upfront_months} months upfront</b>
                <span className="num" style={{ fontSize: 22 }}>
                  {money(pkg.upfront_amount, pkg.currency)}
                </span>
                <small>{save ? `save ${money(save, pkg.currency)}` : `every ${pkg.upfront_months} months`}</small>
              </label>
            ) : null}
          </div>
          <label className="check">
            <input type="checkbox" name="agree" required />
            <span>
              Start my coaching straight away. I understand that if I cancel within 14 days I pay for the coaching I&apos;ve had up to then
              {IS_IMPACT ? (
                <>
                  , and I agree to the{" "}
                  <Link href="/terms#coaching" target="_blank">
                    coaching terms
                  </Link>
                </>
              ) : null}
              .
            </span>
          </label>
          <button className="btn primary block">Pay by card</button>
          <span className="muted small" style={{ textAlign: "center" }}>
            You&apos;ll pay on Stripe&apos;s secure page, and card details never touch this app. Change card or cancel any time from here.
          </span>
        </form>
      )}
      {help}
    </>
  );
}

/** In the Google Play app nothing can be paid for (Play rules), so the page only says where to go. */
export default async function PayPage(props: Parameters<typeof PayPageInner>[0]) {
  const { SITE_DOMAIN } = await getBrand();
  return (
    <>
      <PlayNote>
        Payments for your coaching are made on our website. Visit <b>{SITE_DOMAIN}</b> in your browser, sign in, and tap Payments.
      </PlayNote>
      <div className="no-play" style={{ display: "contents" }}>{await PayPageInner(props)}</div>
    </>
  );
}
