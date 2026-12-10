// Saves a self-guided client's Stripe subscription. Used by the Stripe webhook and, as a backstop, when the client
// comes back from Stripe's checkout page (so the app knows straight away even if the webhook is slow or failing).
import { adminClient } from "@/lib/supabase/admin";
import { stripe, type StripeSubscription } from "@/lib/stripe";
import { saveCoachSubscription } from "@/lib/coach-billing-server";

const iso = (s: number | null | undefined) => (s ? new Date(s * 1000).toISOString() : null);
const KNOWN = new Set(["incomplete", "incomplete_expired", "trialing", "active", "past_due", "unpaid", "canceled", "paused"]);
const UUID = /^[0-9a-f-]{36}$/i;
const LIVE = new Set(["trialing", "active", "past_due", "unpaid"]);

export async function saveSubscription(sub: StripeSubscription, clientHint?: string | null) {
  // A coach paying for the app (0080), not a client paying a coach.
  if (sub.metadata?.kind === "coach") return saveCoachSubscription(sub);
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  // Find whose it is: the subscription id we stored, else the client id we put on it at checkout.
  const { data: found } = await db.from("subscriptions").select("client_id, past_due_since, status").eq("stripe_subscription_id", sub.id).maybeSingle();
  const clientId = found?.client_id ?? (UUID.test(sub.metadata?.client_id ?? "") ? sub.metadata!.client_id : clientHint && UUID.test(clientHint) ? clientHint : null);
  if (!clientId) return;
  const { data: row } = found ? { data: found } : await db.from("subscriptions").select("client_id, past_due_since, status, stripe_subscription_id").eq("client_id", clientId).maybeSingle();
  const status = KNOWN.has(sub.status) ? sub.status : "incomplete";
  // One row per client. A different subscription that has ended (say the old self-guided one, stopped when they
  // moved to a coaching package) must not overwrite the one they're paying now.
  const other = row && "stripe_subscription_id" in row && row.stripe_subscription_id && row.stripe_subscription_id !== sub.id ? (row.stripe_subscription_id as string) : null;
  if (other && !LIVE.has(status) && LIVE.has(row!.status as string)) return;
  // Coaching packages (0068) say which package and option on the subscription.
  const coaching = sub.metadata?.kind === "coaching" && UUID.test(sub.metadata?.package_id ?? "");
  // Paying for coaching while an older subscription is still running: stop the older one, so nobody pays twice.
  if (coaching && other && LIVE.has(status) && LIVE.has(row!.status as string)) {
    try {
      await stripe("DELETE", `subscriptions/${other}`);
    } catch (e) {
      console.error("[stripe] couldn't stop the older subscription", other, e);
    }
  }
  const failing = status === "past_due" || status === "unpaid";
  const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  const { error } = await db.from("subscriptions").upsert(
    {
      client_id: clientId,
      stripe_customer_id: sub.customer,
      stripe_subscription_id: sub.id,
      status,
      trial_end: iso(sub.trial_end),
      current_period_end: iso(periodEnd),
      cancel_at_period_end: !!sub.cancel_at_period_end,
      past_due_since: failing ? (row?.past_due_since ?? new Date().toISOString()) : null,
      ...(sub.trial_end ? { trial_used: true } : {}),
      ...(coaching ? { package_id: sub.metadata!.package_id, choice: sub.metadata?.choice === "upfront" ? "upfront" : "monthly" } : {}),
    },
    { onConflict: "client_id" },
  );
  if (error) throw new Error(`subscriptions upsert: ${error.message}`);
  // Carrying on from a fixed-term package (0077): their package becomes the one they now pay for monthly.
  if (coaching && LIVE.has(status)) {
    const { error: billErr } = await db.from("client_billing").update({ package_id: sub.metadata!.package_id }).eq("client_id", clientId).eq("method", "card");
    if (billErr) console.error("[stripe] couldn't move billing to the new package", billErr);
  }
}

export type CheckoutSession = {
  id: string;
  mode: string;
  status?: string;
  payment_status?: string;
  client_reference_id: string | null;
  subscription?: string | null;
  metadata?: Record<string, string>;
};

/**
 * A fixed-term package has been paid (0077): open to the end of the block. A new sign-up becomes a client straight
 * away, unless a serious health answer means the coach should look first (they stay on the review list, paid).
 */
export async function saveFixedPayment(session: CheckoutSession): Promise<boolean> {
  if (session.mode !== "payment" || session.payment_status !== "paid" || session.metadata?.kind !== "fixed") return false;
  const clientId = session.metadata.client_id;
  const pkgId = session.metadata.package_id;
  if (!UUID.test(clientId ?? "") || !UUID.test(pkgId ?? "")) return false;
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  const { data: pkg } = await db.from("packages").select("name, starts_on, weeks").eq("id", pkgId).maybeSingle();
  if (!pkg?.starts_on || !pkg.weeks) throw new Error("fixed package not found");
  const { data: bill } = await db.from("client_billing").select("fixed_session").eq("client_id", clientId).maybeSingle();
  if (bill?.fixed_session === session.id) return true; // already saved
  const ends = new Date(Date.parse(`${pkg.starts_on}T12:00:00Z`) + (pkg.weeks * 7 - 1) * 86_400_000).toISOString().slice(0, 10);
  const { error } = await db.from("client_billing").upsert(
    { client_id: clientId, package_id: pkgId, method: "card", paid_until: ends, pay_by: null, fixed_session: session.id },
    { onConflict: "client_id" },
  );
  if (error) throw new Error(`client_billing upsert: ${error.message}`);
  await db.from("billing_events").insert({ client_id: clientId, what: `Paid by card: ${pkg.name} (to ${ends})` });
  const { data: intake } = await db.from("client_intake").select("screening_flag").eq("client_id", clientId).maybeSingle();
  if (!intake?.screening_flag) {
    const { error: actErr } = await db.from("profiles").update({ status: "active" }).eq("id", clientId).eq("status", "pending");
    if (actErr) console.error("[fixed-payment] couldn't make them a client", actErr);
  }
  return true;
}

/** A short, safe reason a save didn't work, shown on the subscribe page so it can be fixed (no card details ever). */
export function syncReason(err: unknown) {
  const m = err instanceof Error ? err.message : String(err);
  return m.replace(/(sk|rk|whsec)_[A-Za-z0-9_]+/g, "[key]").slice(0, 160);
}

/**
 * A backstop when the return from checkout or the webhook didn't save it: find their subscription in Stripe by their
 * email, and save the one that was started for them (checkout puts their id on it).
 */
export async function syncFromStripe(userId: string, email: string | null | undefined): Promise<{ ok: boolean; why?: string }> {
  if (!email) return { ok: false, why: "no email" };
  try {
    const customers = await stripe<{ data: { id: string }[] }>("GET", "customers", { email, limit: 5 });
    for (const c of customers.data) {
      const subs = await stripe<{ data: StripeSubscription[] }>("GET", "subscriptions", { customer: c.id, status: "all", limit: 10 });
      const mine = subs.data.filter((s) => s.metadata?.client_id === userId);
      const best = mine.find((s) => s.status === "trialing" || s.status === "active") ?? mine[0];
      if (best) {
        await saveSubscription(best, userId);
        return { ok: best.status === "trialing" || best.status === "active", why: best.status };
      }
    }
    return { ok: false, why: "no subscription found in Stripe" };
  } catch (err) {
    console.error("[stripe-resync]", err);
    return { ok: false, why: syncReason(err) };
  }
}

/**
 * The client is back from Stripe's checkout page: look the session up with Stripe and save the subscription.
 * Only saves it for the person signed in, and only if the session was started for them.
 */
export async function syncCheckout(sessionId: string, userId: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const session = await stripe<CheckoutSession>("GET", `checkout/sessions/${sessionId}`);
  if (session.client_reference_id !== userId) return false;
  if (session.mode === "payment") return saveFixedPayment(session);
  if (session.mode !== "subscription" || !session.subscription) return false;
  const sub = await stripe<StripeSubscription>("GET", `subscriptions/${session.subscription}`);
  await saveSubscription(sub, userId);
  return sub.status === "trialing" || sub.status === "active";
}


