import type { SupabaseClient } from "@supabase/supabase-js";
import { PLANS, bookingUrl } from "@/lib/trial";
import { SELF_GUIDED } from "@/lib/self-guided";
import { cancelCoachingRequest, requestCoaching } from "@/app/actions/upgrade";
import { getBrand } from "@/lib/brand-server";

const ASK_NOTE: Record<string, string> = {
  sql: "This isn't switched on yet. Please try again soon.",
  error: "Something went wrong. Please try again.",
};

const SHORT: Record<string, string> = {
  lifestyle: "Your own programme and targets, a weekly check-in with a video reply, and message me any time",
  prep: "Everything in Lifestyle, plus posing feedback, peak week and a show-day plan",
};

type Req = { plan: string; status: string; created_at: string; decided_at: string | null };

/** Coaching page for self-guided clients: ask to join, no payment here. Never opens Messages (that's coaching only). */
export async function SelfGuidedUpgrade({ supabase, profile, ask, readOnly }: { supabase: SupabaseClient; profile: { id: string; full_name: string | null }; ask?: string; readOnly: boolean }) {
  const { COACH_NAME } = await getBrand();
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const { data } = await supabase.from("coaching_requests").select("plan, status, created_at, decided_at").eq("client_id", profile.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const last = data as Req | null;
  const book = bookingUrl();

  if (last?.status === "open") {
    const name = PLANS.find((p) => p.key === last.plan)?.name ?? "coaching";
    return (
      <>
        <span className="eyebrow">Coaching with {COACH_NAME}</span>
        <h1>
          Request sent<span>thanks, {first}</span>
        </h1>
        <p className="alert ok small" style={{ margin: 0 }}>
          You&apos;ve asked to join <b>{name}</b>. I&apos;ll take a look and email you within a few days. Nothing&apos;s changed yet: your self-guided plan and your £{SELF_GUIDED.monthly} carry on as normal until I accept you.
        </p>
        {book ? (
          <a href={book} target="_blank" rel="noopener" className="btn block">
            Book a 15 minute call
          </a>
        ) : null}
        {readOnly ? null : (
          <form action={cancelCoachingRequest} style={{ textAlign: "center" }}>
            <button className="link small" style={{ color: "var(--muted)", fontWeight: 400 }}>
              Changed your mind? Cancel the request
            </button>
          </form>
        )}
      </>
    );
  }

  const recentlyDeclined = last?.status === "declined" && last.decided_at && Date.now() - Date.parse(last.decided_at) < 30 * 86_400_000;
  return (
    <>
      <span className="eyebrow">Coaching with {COACH_NAME}</span>
      <h1>
        Ready for more?<span>here&apos;s how it works</span>
      </h1>
      {recentlyDeclined ? <p className="alert small">I couldn&apos;t take you on just now, so you&apos;re carrying on with self-guided. You&apos;re welcome to ask again.</p> : null}
      {ask && ASK_NOTE[ask] ? (
        <p className="alert error small" role="alert">
          {ASK_NOTE[ask]}
        </p>
      ) : null}
      <form action={requestCoaching} className="stack" style={{ gap: 10 }}>
        {PLANS.map((p, i) => (
          <label key={p.key} className="choice" style={{ padding: "12px 14px" }}>
            <input type="radio" name="plan" value={p.key} defaultChecked={i === 0} />
            <span className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <b>{p.name}</b>
              <span>
                <b className="num">£{p.monthly}</b>
                <span className="muted small"> / month</span>
              </span>
            </span>
            <small>{SHORT[p.key]}</small>
          </label>
        ))}
        <p className="small muted" style={{ margin: 0 }}>
          10% off your first month, or every month if you pay 3 months up front.
        </p>
        <label className="stack" style={{ gap: 6 }}>
          <span className="small">
            <b>Anything you&apos;d like me to know?</b> <span className="muted">(optional)</span>
          </span>
          <textarea name="note" className="ctl" rows={3} maxLength={1000} placeholder="e.g. I've stalled at 68 kg and I've got a holiday in May" />
        </label>
        {readOnly ? null : <button className="btn primary block">Ask to join</button>}
      </form>
      <div className="stack small" style={{ gap: 5 }}>
        <b>What happens next</b>
        <span>1. I&apos;ll look at your logs and email you within a few days</span>
        <span>2. If we&apos;re a good fit, you pay by bank transfer in pounds</span>
        <span>3. Your £{SELF_GUIDED.monthly} stops the day I accept you, so you never pay twice. Everything you&apos;ve logged stays.</span>
      </div>
      {book ? (
        <a href={book} target="_blank" rel="noopener" className="btn block">
          Book a 15 minute call
        </a>
      ) : null}
    </>
  );
}
