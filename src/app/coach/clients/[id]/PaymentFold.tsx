import type { SupabaseClient } from "@supabase/supabase-js";
import { Fold } from "@/components/Fold";
import { SaveButton } from "@/components/SaveButton";
import { setClientBilling, setClientOverride } from "@/app/actions/payments";
import { loadClientPayment } from "@/lib/payments-server";
import { addDays, todayIn } from "@/lib/nutrition";
import { describePackage, longDay, money, shortDay, stateChip, type Package } from "@/lib/payments";

const NOTE: Record<string, string> = {
  saved: "Saved.",
  error: "That didn't save. Try again.",
  pick: "Pick a package for card payments.",
};

/** The Payment card on a coached client's Overview (0068): package, how they pay, more time, pause. */
export async function PaymentFold({ supabase, clientId, timeZone, note }: { supabase: SupabaseClient; clientId: string; timeZone: string | null; note?: string }) {
  const today = todayIn(timeZone);
  const [pay, { data: pkgs, error }, { data: events }] = await Promise.all([
    loadClientPayment(supabase, clientId, today),
    supabase.from("packages").select("*").order("sort").order("created_at"),
    supabase.from("billing_events").select("what, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(5),
  ]);
  if (error || !pay.ready) return null; // before 0068
  const packages = (pkgs ?? []) as Package[];
  const { billing: b, sub, state, pkg } = pay;
  const chip = stateChip(state, today);
  const subPkg = sub?.package_id ? packages.find((p) => p.id === sub.package_id) : null;
  const method = b?.method ?? "none";
  const urgent = state.state === "failing" || state.state === "blocked";
  return (
    <Fold id="ov-pay" title="Payment" tone={urgent ? "warn" : undefined} open={urgent || !!note} sum={[pkg?.name, chip.text].filter(Boolean).join(" · ")}>
      {note && NOTE[note] ? (
        <p
          className="small"
          style={{
            margin: 0,
            color: note === "saved" ? "var(--pink-hi)" : "var(--warn)",
          }}
        >
          {NOTE[note]}
        </p>
      ) : null}
      {sub && sub.stripe_subscription_id ? (
        <dl className="facts">
          <dt>Card</dt>
          <dd>
            {subPkg
              ? `${subPkg.name}, ${sub.choice === "upfront" && subPkg.upfront_amount ? `${money(subPkg.upfront_amount, subPkg.currency)} every ${subPkg.upfront_months} months` : `${money(subPkg.monthly_amount ?? 0, subPkg.currency)} a month`}`
              : "Coaching"}
            <span className="muted"> · {sub.status === "active" ? (sub.cancel_at_period_end ? "cancelled" : "paying") : sub.status.replace("_", " ")}</span>
          </dd>
          {sub.current_period_end ? (
            <>
              <dt>{sub.cancel_at_period_end || sub.status === "canceled" ? "Ends" : "Next payment"}</dt>
              <dd>{longDay(sub.current_period_end)}</dd>
            </>
          ) : null}
          {sub.stripe_customer_id ? (
            <>
              <dt>Stripe</dt>
              <dd>
                <a href={`https://dashboard.stripe.com/customers/${sub.stripe_customer_id}`} target="_blank" rel="noreferrer">
                  Open in Stripe ›
                </a>
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {!packages.length ? (
        <p className="muted small" style={{ margin: 0 }}>
          Add your packages on the <a href="/coach/payments">Payments</a> page first.
        </p>
      ) : (
        <form action={setClientBilling} className="stack" style={{ gap: 10 }}>
          <input type="hidden" name="client" value={clientId} />
          <div className="grid2">
            <label className="field">
              Package
              <select className="ctl" name="package" defaultValue={b?.package_id ?? ""}>
                <option value="">None</option>
                {packages
                  .filter((p) => p.active || p.id === b?.package_id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}: {describePackage(p)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              How they pay
              <select className="ctl" name="method" defaultValue={method}>
                <option value="card">Card, in the app</option>
                <option value="bank">Bank transfer</option>
                <option value="none">Not managed in the app</option>
              </select>
            </label>
            <label className="field">
              Card: first payment by <span className="hint">paused after this if not paid</span>
              <input className="ctl" type="date" name="pay_by" defaultValue={b?.pay_by ?? addDays(today, 7)} />
            </label>
            <label className="field">
              Bank transfer: paid up to <span className="hint">7 days&apos; grace after this</span>
              <input className="ctl" type="date" name="paid_until" defaultValue={b?.paid_until ?? ""} />
            </label>
          </div>
          <SaveButton label="Save payment" />
          {sub && LIVE(sub.status) && b?.package_id && sub.package_id !== b.package_id ? (
            <p className="muted small" style={{ margin: 0 }}>
              They&apos;re still paying for {subPkg?.name ?? "their old package"}. To move them, cancel that in Stripe and they&apos;ll be asked to pay for the new one.
            </p>
          ) : null}
        </form>
      )}
      {b && method !== "none" ? (
        <div className="row" style={{ gap: 8 }}>
          <form action={setClientOverride} className="row" style={{ gap: 8 }}>
            <input type="hidden" name="client" value={clientId} />
            <input type="hidden" name="what" value="time" />
            <input className="ctl" type="date" name="until" defaultValue={b.keep_access_until ?? addDays(today, 7)} style={{ width: "auto" }} aria-label="More time until" />
            <button className="btn small">{b.keep_access_until && b.keep_access_until >= today ? "Change more time" : "Give more time"}</button>
          </form>
          {b.keep_access_until && b.keep_access_until >= today ? (
            <form action={setClientOverride}>
              <input type="hidden" name="client" value={clientId} />
              <input type="hidden" name="what" value="time" />
              <button className="link small">Clear (to {shortDay(b.keep_access_until)})</button>
            </form>
          ) : null}
          <form action={setClientOverride}>
            <input type="hidden" name="client" value={clientId} />
            <input type="hidden" name="what" value={b.paused ? "unpause" : "pause"} />
            <button className="btn small">{b.paused ? "Unpause" : "Pause now"}</button>
          </form>
        </div>
      ) : null}
      {events?.length ? (
        <p className="muted small" style={{ margin: 0 }}>
          {events.map((e) => `${shortDay(e.created_at as string)}: ${e.what as string}`).join(" · ")}
        </p>
      ) : null}
    </Fold>
  );
}

const LIVE = (s: string) => ["active", "trialing", "past_due", "unpaid"].includes(s);
