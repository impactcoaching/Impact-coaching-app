import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { requireProfileAnyAccess } from "@/lib/auth";
import { finishCoachSignup } from "@/app/actions/coach-signup";
import { loadCoachBilling } from "@/lib/coach-billing-server";
import { COACH_PLAN } from "@/lib/coach-billing";
import { PLATFORM_DOMAIN } from "@/lib/brand";

const ERRORS: Record<string, string> = {
  business: "Couldn't set up your business just then. Please try again, or get in touch if it keeps happening.",
  sql: "Coach sign-up isn't switched on yet. Please get in touch.",
  setup: "Card payments aren't switched on yet. Your account is saved: please get in touch and we'll sort it.",
  stripe: "Couldn't open the card page. Please try again.",
};

// Step 2 of coach sign-up: their email is confirmed, now make the business and add a card.
export default async function CoachFinish({ searchParams }: { searchParams: Promise<{ error?: string; cancelled?: string }> }) {
  const { user, profile } = await requireProfileAnyAccess();
  const sp = await searchParams;
  const m = user.user_metadata ?? {};
  if (profile.role === "coach") {
    const b = await loadCoachBilling(profile.coach_id);
    if (!b || b.is_owner || b.billing_status) redirect("/coaches/welcome");
  } else if (m.signup !== "coach") redirect("/app");
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const err = ERRORS[sp.error ?? ""];
  return (
    <main className="narrow no-play">
      <Brand sub="FOR COACHES" href="/coaches" />
      <span className="eyebrow" style={{ marginTop: 16 }}>
        Hi {first}
      </span>
      <h1>
        Add your card<span>start your free month</span>
      </h1>
      <div className="card stack" style={{ gap: 6 }}>
        <b>{String(m.business_name ?? "Your business")}</b>
        <span className="muted small">
          {String(m.slug ?? "")}.{PLATFORM_DOMAIN}
        </span>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Free for {COACH_PLAN.trialDays} days, then NZ${COACH_PLAN.monthlyNzd} a month. Cancel any time before then and you pay nothing. Your card goes on Stripe&apos;s secure page,
        never in the app.
      </p>
      {sp.cancelled ? <p className="alert">No card added yet. Your account is saved, so carry on whenever you&apos;re ready.</p> : null}
      {err ? <p className="alert error">{err}</p> : null}
      <form action={finishCoachSignup}>
        <button className="btn primary block">Add card and start</button>
      </form>
    </main>
  );
}
