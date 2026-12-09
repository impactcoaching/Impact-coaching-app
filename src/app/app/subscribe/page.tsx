import Link from "next/link";
import { PlayNote } from "@/components/PlayNote";
import { redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { openBilling, setReminderEmails, startCheckout } from "@/app/actions/self-guided";
import { SELF_GUIDED, SUB_LABEL, subscriptionOk } from "@/lib/self-guided";
import { showsKj } from "@/lib/nutrition";
import { syncFromStripe } from "@/lib/subscription-sync";
import { stripeReady } from "@/lib/stripe";
import { GOALS } from "@/lib/options";
import { getBrand } from "@/lib/brand-server";

const ERRORS: Record<string, string> = {
  agree: "Please tick the box to say you've read the terms.",
  setup: "Card payments aren't switched on yet. Please try again soon.",
  stripe: "Something went wrong opening the payment page. Please try again.",
};

const longDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null);

export default async function SubscribePage({ searchParams }: { searchParams: Promise<{ error?: string; cancelled?: string; pending?: string; why?: string }> }) {
  const { COACH_NAME, SITE_DOMAIN } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  if (profile.status !== "self_guided") redirect("/app");
  const sp = await searchParams;
  const [{ data: sub }, { data: prog }, { data: plan }, { data: cardio }, { data: intake }] = await Promise.all([
    supabase.from("subscriptions").select("*").eq("client_id", user.id).maybeSingle(),
    supabase.from("programmes").select("name, workouts(id)").eq("client_id", user.id).eq("is_live", true).limit(1).maybeSingle(),
    supabase.from("nutrition_plans").select("day_types(kcal, protein_g, weekdays, week)").eq("client_id", user.id).eq("is_live", true).limit(1).maybeSingle(),
    supabase.from("cardio_plans").select("daily_steps, weekly_minutes").eq("client_id", user.id).maybeSingle(),
    supabase.from("client_intake").select("goal").eq("client_id", user.id).maybeSingle(),
  ]);
  let ok = subscriptionOk(sub);
  // Been to Stripe's checkout but nothing saved here yet (a slow or failed webhook): check with Stripe directly.
  let why = sp.why ?? "";
  if (!ok && !readOnly && stripeReady() && sub?.status !== "canceled") {
    const { count } = await supabase.from("consents").select("id", { count: "exact", head: true }).eq("client_id", user.id).eq("kind", "self_guided_terms");
    if (count) {
      const { data: me } = await supabase.auth.getUser();
      const r = await syncFromStripe(user.id, me.user?.email);
      if (r.ok) redirect(sp.pending ? "/app/how-it-works?new=1" : "/app/subscribe");
      if (r.why) why = [why, r.why].filter(Boolean).join("; ");
    }
  }
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const days = ((plan?.day_types as { kcal: number | null; protein_g: number | null; weekdays: number[] | null; week: number | null }[] | undefined) ?? []).filter((d) => d.kcal != null && (d.week == null || d.week === 1));
  const wt = (d: (typeof days)[number]) => Math.max(1, d.weekdays?.length ?? 0);
  const total = days.reduce((a, d) => a + wt(d), 0);
  const kcal = total ? Math.round(days.reduce((a, d) => a + (d.kcal ?? 0) * wt(d), 0) / total / 25) * 25 : null;
  const protein = days.length ? Math.max(...days.map((d) => d.protein_g ?? 0)) : null;
  const goal = GOALS.find((g) => g.value === intake?.goal)?.label;

  if (ok && sub) {
    // Before 0048 there's no column: the setting just doesn't show.
    const { data: rem } = await supabase.from("sg_plans").select("reminder_emails").eq("client_id", user.id).maybeSingle();
    const reminders = rem && "reminder_emails" in rem ? (rem.reminder_emails as boolean) : null;
    return (
      <>
        <Link href="/app" className="small">
          ← Home
        </Link>
        <span className="eyebrow">Your subscription</span>
        <h1>
          Self-guided<span className="no-play">£{SELF_GUIDED.monthly} a month</span>
        </h1>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <b>Status</b>
            <span className="chip pink">{SUB_LABEL[sub.status] ?? sub.status}</span>
          </div>
          {sub.status === "trialing" && sub.trial_end ? <p className="small no-play" style={{ margin: 0 }}>Your free days end on {longDate(sub.trial_end)}. The first £{SELF_GUIDED.monthly} is taken then.</p> : null}
          {sub.status === "active" && sub.current_period_end ? (
            <p className="small" style={{ margin: 0 }}>
              {sub.cancel_at_period_end ? `Cancelled. You keep everything until ${longDate(sub.current_period_end)}.` : `Next payment of £${SELF_GUIDED.monthly} on ${longDate(sub.current_period_end)}.`}
            </p>
          ) : null}
          {sub.status === "past_due" || sub.status === "unpaid" ? (
            <p className="alert small" style={{ margin: 0 }}>
              Your last payment didn&apos;t go through. Update your card within 7 days to keep adding to your app.
            </p>
          ) : null}
          {!readOnly ? (
            <form action={openBilling} className="no-play">
              <button className="btn block">Change card, see receipts or cancel</button>
            </form>
          ) : null}
          <span className="muted small no-play">Opens Stripe&apos;s secure billing page. Card details are never stored in this app.</span>
          <PlayNote card={false}>
            To change your card, see receipts or cancel, sign in at <b>{SITE_DOMAIN}</b> in your browser and tap Account.
          </PlayNote>
        </div>
        {reminders != null ? (
          <div className="card">
            <h2>Reminder emails</h2>
            <p className="muted small" style={{ margin: 0 }}>
              {reminders
                ? "On. We'll email you when your check-in is due, and if you haven't weighed in for 3 days."
                : "Off. You won't get emails about check-ins or weigh-ins. Your Home page still shows when your check-in is due."}
            </p>
            {!readOnly ? (
              <form action={setReminderEmails}>
                <input type="hidden" name="on" value={reminders ? "0" : "1"} />
                <button className="btn small">{reminders ? "Turn them off" : "Turn them on"}</button>
              </form>
            ) : null}
          </div>
        ) : null}
        <Link href="/app/help" className="card row" style={{ justifyContent: "space-between", textDecoration: "none", color: "var(--fg)" }}>
          <span>
            <b>Help and support</b>
            <br />
            <span className="muted small">Answers, or get in touch</span>
          </span>
          <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>›</span>
        </Link>
        <Link href="/app/delete-account" className="card row" style={{ justifyContent: "space-between", textDecoration: "none", color: "var(--fg)" }}>
          <span>
            <b>Delete my account</b>
            <br />
            <span className="muted small">Remove your account and everything in it</span>
          </span>
          <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>›</span>
        </Link>
        <Link href="/app/join-coaching" className="card row no-play" style={{ justifyContent: "space-between", textDecoration: "none", color: "var(--fg)" }}>
          <span>
            <b>Coaching with {COACH_NAME}</b>
            <br />
            <span className="muted small">Your own plan and a weekly video reply</span>
          </span>
          <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>›</span>
        </Link>
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
          <Link href="/terms">Self-guided terms</Link> · <Link href="/privacy">Privacy policy</Link>
        </p>
      </>
    );
  }

  const restarting = !!sub && sub.status !== "none";
  return (
    <>
      <span className="eyebrow">{restarting ? "Self-guided" : "Based on your answers"}</span>
      <h1>
        {restarting ? "Pick up" : "Here's your"}
        <span>{restarting ? "where you left off" : `plan, ${first}`}</span>
      </h1>
      {sp.pending ? (
        <p className="alert small">
          Thanks! Stripe is still confirming your card. Give it a minute, then pull down to refresh. Don&apos;t start again, or you could be signed up twice.
          {why ? <span className="muted" style={{ display: "block", marginTop: 6, fontSize: 12 }}>Details for {COACH_NAME}: {why}</span> : null}
        </p>
      ) : null}
      {sp.cancelled ? <p className="alert small">No problem, nothing was taken. Your plan is here whenever you&apos;re ready.</p> : null}
      {sub && (sub.status === "past_due" || sub.status === "unpaid") ? (
        <p className="alert small">Your last payment didn&apos;t go through, so you can look back at everything but not add anything new. Update your card to carry on.</p>
      ) : sub && sub.status === "canceled" ? (
        <p className="alert small">Your subscription has ended, so you can look back at everything but not add anything new. Restart any time and everything&apos;s still here.</p>
      ) : null}

      <div className="card">
        <span className="eyebrow">Training</span>
        <h3>{prog?.name ?? "Your programme"}</h3>
        <div className="kv">
          {goal ? (
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="muted">Goal</span>
              <span>{goal}</span>
            </div>
          ) : null}
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted">Workouts</span>
            <span>{(prog?.workouts as unknown[] | undefined)?.length ?? 0} a week</span>
          </div>
        </div>
      </div>
      <div className="card">
        <span className="eyebrow">Food and movement</span>
        {kcal ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted">Calories</span>
            <span className="num">
              {kcal.toLocaleString("en-GB")} kcal{showsKj(profile.country) ? ` (${Math.round(kcal * 4.184).toLocaleString("en-GB")} kJ)` : ""}
            </span>
          </div>
        ) : null}
        {protein ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted">Protein</span>
            <span className="num">{protein} g</span>
          </div>
        ) : null}
        {cardio?.daily_steps ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted">Steps</span>
            <span className="num">{cardio.daily_steps.toLocaleString("en-GB")} a day</span>
          </div>
        ) : null}
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="muted">Cardio</span>
          <span className="num">{cardio?.weekly_minutes ?? 0} min a week, easy</span>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          These adjust every 2 weeks from your check-ins, within safe limits I&apos;ve set.
        </p>
      </div>

      <div className="card small">
        <ul className="ticks">
          {SELF_GUIDED.includes.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <span className="muted">{SELF_GUIDED.excludes}</span>
      </div>

      {sp.error && ERRORS[sp.error] ? (
        <p className="alert error" role="alert">
          {ERRORS[sp.error]}
        </p>
      ) : null}
      <PlayNote>
        To {restarting ? "restart" : "start"} self-guided, visit <b>{SITE_DOMAIN}</b> in your browser and sign in with the same email.
        Your plan is saved and waiting.
      </PlayNote>
      {readOnly ? null : (
        <form action={startCheckout} className="stack no-play" id="start">
          <label className="check">
            <input type="checkbox" name="agree" required />
            <span>
              I&apos;d like to start straight away. I understand that once I start, I lose my 14-day right to cancel for a refund, and I agree to the{" "}
              <Link href="/terms" target="_blank">
                self-guided terms
              </Link>
              .
            </span>
          </label>
          <button className="btn primary block">{sub?.trial_used ? `Restart for £${SELF_GUIDED.monthly} a month` : `Start my ${SELF_GUIDED.freeDays} free days`}</button>
          <span className="muted small" style={{ textAlign: "center" }}>
            {sub?.trial_used ? "" : `Then £${SELF_GUIDED.monthly} a month. `}Cancel any time. Got a code? Add it on the next page. You&apos;ll pay on Stripe&apos;s secure page, and card details never touch this app.
          </span>
        </form>
      )}
    </>
  );
}
