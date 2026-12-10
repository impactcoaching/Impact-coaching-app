// Saves a self-guided client's Stripe subscription. Used by the Stripe webhook and, as a backstop, when the client
// comes back from Stripe's checkout page (so the app knows straight away even if the webhook is slow or failing).
import { adminClient } from "@/lib/supabase/admin";
import { stripe, type StripeSubscription } from "@/lib/stripe";
import { saveCoachSubscription } from "@/lib/coach-billing-server";
import { accountIsClientsCoach } from "@/lib/stripe-connect";

const iso = (s: number | null | undefined) =>
  s ? new Date(s * 1000).toISOString() : null;
const KNOWN = new Set([
  "incomplete",
  "incomplete_expired",
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "canceled",
  "paused",
]);
const UUID = /^[0-9a-f-]{36}$/i;
const LIVE = new Set(["trialing", "active", "past_due", "unpaid"]);

/**
 * `account` is set when the subscription lives in a coach's own connected Stripe account (0089). Only coaching
 * subscriptions are taken from there, and only for that coach's own clients.
 */
export async function saveSubscription(
  sub: StripeSubscription,
  clientHint?: string | null,
  account: string | null = null,
) {
  // A coach paying for the app (0080), not a client paying a coach. Only ever in the platform's own account.
  if (sub.metadata?.kind === "coach")
    return account ? undefined : saveCoachSubscription(sub);
  if (account && sub.metadata?.kind !== "coaching") return;
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  // Find whose it is: the subscription id we stored, else the client id we put on it at checkout.
  const { data: found } = await db
    .from("subscriptions")
    .select("client_id, past_due_since, status, stripe_account")
    .eq("stripe_subscription_id", sub.id)
    .maybeSingle();
  // Subscription ids are only unique within one Stripe account.
  const same =
    found && (found.stripe_account ?? null) === account ? found : null;
  const clientId =
    same?.client_id ??
    (UUID.test(sub.metadata?.client_id ?? "")
      ? sub.metadata!.client_id
      : clientHint && UUID.test(clientHint)
        ? clientHint
        : null);
  if (!clientId) return;
  // A coach's account can only ever change their own clients' payments.
  if (account && !(await accountIsClientsCoach(clientId, account))) return;
  const { data: row } = same
    ? { data: same }
    : await db
        .from("subscriptions")
        .select(
          "client_id, past_due_since, status, stripe_subscription_id, stripe_account",
        )
        .eq("client_id", clientId)
        .maybeSingle();
  const status = KNOWN.has(sub.status) ? sub.status : "incomplete";
  // One row per client. A different subscription that has ended (say the old self-guided one, stopped when they
  // moved to a coaching package) must not overwrite the one they're paying now.
  const other =
    row &&
    "stripe_subscription_id" in row &&
    row.stripe_subscription_id &&
    (row.stripe_subscription_id !== sub.id ||
      (row.stripe_account ?? null) !== account)
      ? (row.stripe_subscription_id as string)
      : null;
  const otherAccount =
    (row?.stripe_account as string | null | undefined) ?? null;
  if (other && !LIVE.has(status) && LIVE.has(row!.status as string)) return;
  // Coaching packages (0068) say which package and option on the subscription.
  const coaching =
    sub.metadata?.kind === "coaching" &&
    UUID.test(sub.metadata?.package_id ?? "");
  // Paying for coaching while an older subscription is still running: stop the older one, so nobody pays twice.
  if (
    coaching &&
    other &&
    LIVE.has(status) &&
    LIVE.has(row!.status as string)
  ) {
    try {
      await stripe("DELETE", `subscriptions/${other}`, {}, otherAccount);
    } catch (e) {
      console.error("[stripe] couldn't stop the older subscription", other, e);
    }
  }
  const failing = status === "past_due" || status === "unpaid";
  const periodEnd =
    sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  const { error } = await db.from("subscriptions").upsert(
    {
      client_id: clientId,
      stripe_customer_id: sub.customer,
      stripe_subscription_id: sub.id,
      stripe_account: account,
      status,
      trial_end: iso(sub.trial_end),
      current_period_end: iso(periodEnd),
      cancel_at_period_end: !!sub.cancel_at_period_end,
      past_due_since: failing
        ? (row?.past_due_since ?? new Date().toISOString())
        : null,
      ...(sub.trial_end ? { trial_used: true } : {}),
      ...(coaching
        ? {
            package_id: sub.metadata!.package_id,
            choice: sub.metadata?.choice === "upfront" ? "upfront" : "monthly",
          }
        : {}),
    },
    { onConflict: "client_id" },
  );
  if (error) throw new Error(`subscriptions upsert: ${error.message}`);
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
export async function syncFromStripe(
  userId: string,
  email: string | null | undefined,
): Promise<{ ok: boolean; why?: string }> {
  if (!email) return { ok: false, why: "no email" };
  try {
    const customers = await stripe<{ data: { id: string }[] }>(
      "GET",
      "customers",
      { email, limit: 5 },
    );
    for (const c of customers.data) {
      const subs = await stripe<{ data: StripeSubscription[] }>(
        "GET",
        "subscriptions",
        { customer: c.id, status: "all", limit: 10 },
      );
      const mine = subs.data.filter((s) => s.metadata?.client_id === userId);
      const best =
        mine.find((s) => s.status === "trialing" || s.status === "active") ??
        mine[0];
      if (best) {
        await saveSubscription(best, userId);
        return {
          ok: best.status === "trialing" || best.status === "active",
          why: best.status,
        };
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
export async function syncCheckout(
  sessionId: string,
  userId: string,
  account: string | null = null,
): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const session = await stripe<{
    client_reference_id: string | null;
    mode: string;
    subscription: string | null;
    status: string;
  }>("GET", `checkout/sessions/${sessionId}`, {}, account);
  if (
    session.client_reference_id !== userId ||
    session.mode !== "subscription" ||
    !session.subscription
  )
    return false;
  const sub = await stripe<StripeSubscription>(
    "GET",
    `subscriptions/${session.subscription}`,
    {},
    account,
  );
  await saveSubscription(sub, userId, account);
  return sub.status === "trialing" || sub.status === "active";
}
