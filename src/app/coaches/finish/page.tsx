import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { SignOutLink } from "@/components/AccountLinks";
import { requireProfileAnyAccess } from "@/lib/auth";
import { finishCoachSignup } from "@/app/actions/coach-signup";
import { coachYearlyReady, loadCoachBilling } from "@/lib/coach-billing-server";
import { COACH_PLAN, asInterval, priceLine } from "@/lib/coach-billing";
import { PLATFORM_DOMAIN } from "@/lib/brand";

const ERRORS: Record<string, string> = {
  business: "Couldn't set up your business just then. Please try again, or get in touch if it keeps happening.",
  sql: "Coach sign-up isn't switched on yet. Please get in touch.",
  setup: "Card payments aren't switched on yet. Your account is saved: please get in touch and we'll sort it.",
  stripe: "Couldn't open the card page. Please try again.",
};

// Step 2 of coach sign-up: their email is confirmed, now make the business and add a card.
export default async function CoachFinish({ searchParams }: { searchParams: Promise<{ error?: string; cancelled?: string; why?: string }> }) {
  const { user, profile } = await requireProfileAnyAccess();
  const sp = await searchParams;
  const m = user.user_metadata ?? {};
  if (profile.role === "coach") {
    const b = await loadCoachBilling(profile.coach_id);
    if (!b || b.is_owner || b.billing_status) redirect("/coaches/welcome");
  } else if (m.signup !== "coach") redirect("/app");
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const err = ERRORS[sp.error ?? ""];
  const yearly = coachYearlyReady();
  const plan = yearly ? asInterval(m.plan) : "month";
  const other = plan === "year" ? "month" : "year";
  return (
    <main className="narrow no-play">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="FOR COACHES" href="/coaches" />
        <SignOutLink />
      </div>
      <span className="eyebrow" style={{ marginTop: 16 }}>
        Hi {first}
      </span>
      <h1>
        {plan === "year" ? "Pay for your year" : "Add your card"}
        <span>{plan === "year" ? "12 months, paid today" : "start your free month"}</span>
      </h1>
      <div className="card stack" style={{ gap: 6 }}>
        <b>{String(m.business_name ?? "Your business")}</b>
        <span className="muted small">
          {String(m.slug ?? "")}.{PLATFORM_DOMAIN}
        </span>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {plan === "year"
          ? `NZ$${COACH_PLAN.yearlyNzd.toLocaleString("en-NZ")} is taken from your card today and covers 12 months, so you get 2 months free. It renews each year unless you cancel.`
          : `Free for ${COACH_PLAN.trialDays} days, then ${priceLine(plan)}. Cancel any time before then and you pay nothing.`}{" "}
        Your card goes on Stripe&apos;s secure page, never in the app.
      </p>
      {sp.cancelled ? <p className="alert">No card added yet. Your account is saved, so carry on whenever you&apos;re ready.</p> : null}
      {err ? (
        <p className="alert error">
          {err}
          {sp.why ? <span className="small" style={{ display: "block", opacity: 0.7, marginTop: 6 }}>Details: {sp.why.slice(0, 140)}</span> : null}
        </p>
      ) : null}
      <form action={finishCoachSignup} className="stack" style={{ gap: 8 }}>
        <button className="btn primary block" name="plan" value={plan}>
          {plan === "year" ? `Pay NZ$${COACH_PLAN.yearlyNzd.toLocaleString("en-NZ")} now` : "Add card and start free month"}
        </button>
        {yearly ? (
          <button className="link small" name="plan" value={other} style={{ alignSelf: "center" }}>
            {other === "year" ? `Or pay ${priceLine("year")} upfront instead` : `Or start a free month, then ${priceLine("month")}`}
          </button>
        ) : null}
      </form>
    </main>
  );
}
