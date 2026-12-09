import { redirect } from "next/navigation";
import { requireCoachAnyAccess } from "@/lib/auth";
import { coachCheckout, openCoachBilling } from "@/app/actions/coach-signup";
import { coachYearlyReady, loadCoachBilling, syncCoachCheckout } from "@/lib/coach-billing-server";
import { COACH_PLAN, asInterval, coachAccess, priceLine, shortDate } from "@/lib/coach-billing";

const ERRORS: Record<string, string> = {
  setup: "Card payments aren't switched on yet. Please get in touch.",
  stripe: "Couldn't reach Stripe just then. Please try again.",
};

// The coach's own plan for the app (0080): free month, then monthly by card through Stripe.
export default async function CoachBilling({ searchParams }: { searchParams: Promise<{ session_id?: string; cancelled?: string; error?: string; locked?: string }> }) {
  const { profile } = await requireCoachAnyAccess();
  const sp = await searchParams;
  if (sp.session_id && profile.coach_id) await syncCoachCheckout(sp.session_id, profile.coach_id);
  const b = await loadCoachBilling(profile.coach_id);
  if (!b || b.is_owner) redirect("/coach");
  const access = coachAccess(b);
  const st = b.billing_status;
  const live = st === "trialing" || st === "active" || st === "past_due" || st === "unpaid";
  const err = ERRORS[sp.error ?? ""];
  const graceEnds = b.past_due_since ? new Date(Date.parse(b.past_due_since) + COACH_PLAN.graceDays * 86_400_000).toISOString() : null;
  const interval = asInterval(b.billing_interval);
  const price = priceLine(interval);
  const yearly = coachYearlyReady();
  let head = "";
  let line = "";
  if (!st) {
    head = "No card added yet";
    line = `Add a card to start your free ${COACH_PLAN.trialDays} days. Nothing is charged until they're up, and you can cancel any time before.`;
  } else if (st === "trialing") {
    head = "Free month";
    line = b.cancel_at_period_end ? `Cancelled: your app stays open until ${shortDate(b.trial_ends_at)}.` : `Free until ${shortDate(b.trial_ends_at)}, then ${price}.`;
  } else if (st === "active") {
    head = "Paid up";
    line = b.cancel_at_period_end ? `Cancelled: your app stays open until ${shortDate(b.current_period_end)}.` : `Next payment ${shortDate(b.current_period_end)}.`;
  } else if (st === "past_due" || st === "unpaid") {
    head = "Payment didn't go through";
    line = access === "grace" && graceEnds ? `Update your card by ${shortDate(graceEnds)} to keep your app open.` : "Your app is read only until your card is updated. Nothing has been deleted.";
  } else {
    head = "Plan ended";
    line = "Your app is read only. Nothing has been deleted: start your plan again to carry on.";
  }
  return (
    <>
      <span className="eyebrow">Billing</span>
      <h1>
        Your plan<span>{st ? price : priceLine("month")}</span>
      </h1>
      {err ? <p className="alert error">{err}</p> : null}
      {sp.locked && access === "locked" ? <p className="alert">That wasn&apos;t saved: your app is read only until billing is sorted.</p> : null}
      <div className="card stack" style={{ gap: 8 }}>
        <b>{head}</b>
        <span className="muted small">{line}</span>
      </div>
      {sp.cancelled ? <p className="alert">No changes made.</p> : null}
      {live ? (
        <form action={openCoachBilling}>
          <button className="btn primary">Change card, see invoices or cancel</button>
        </form>
      ) : (
        <form action={coachCheckout} className="stack no-play" style={{ gap: 8 }}>
          <button className="btn primary" name="plan" value="month">
            {st ? "Start again" : "Add card and start free month"}: {priceLine("month")}
          </button>
          {yearly ? (
            <button className="btn" name="plan" value="year">
              Or pay {priceLine("year")} upfront today (2 months free)
            </button>
          ) : null}
        </form>
      )}
      <p className="muted small" style={{ margin: 0 }}>
        Payments are handled by Stripe. Your card details never touch this app.
      </p>
    </>
  );
}
