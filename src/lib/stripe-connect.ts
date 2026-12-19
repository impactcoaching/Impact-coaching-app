// Stripe Connect (0089): each coach business connects its own Stripe account, so client card payments go straight
// to that coach. The platform owner's business uses the platform's own account, as before. Server only.
import { createHmac, timingSafeEqual } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { stripe, siteUrl } from "@/lib/stripe";

export type CoachStripe = {
  coach_id: string;
  account_id: string;
  business_name: string | null;
  charges_enabled: boolean;
  details_submitted: boolean;
  livemode: boolean;
};

/** Connecting needs the platform's Connect client id (Stripe > Settings > Connect > Onboarding options > OAuth). */
export const connectReady = () =>
  !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_CONNECT_CLIENT_ID;

/**
 * The platform's share of each client payment made in a coach's own Stripe account, in percent.
 * STRIPE_CONNECT_FEE_PERCENT in Vercel; unset or 0 means none. Never applies to the owner's own business.
 */
export function platformFeePercent(): number {
  const n = Number(process.env.STRIPE_CONNECT_FEE_PERCENT ?? 0);
  return Number.isFinite(n) && n > 0
    ? Math.min(Math.round(n * 100) / 100, 20)
    : 0;
}

export async function loadCoachStripe(
  coachId: string | null | undefined,
): Promise<CoachStripe | null> {
  if (!coachId) return null;
  const db = adminClient();
  if (!db) return null;
  const { data, error } = await db
    .from("coach_stripe")
    .select("*")
    .eq("coach_id", coachId)
    .maybeSingle<CoachStripe>();
  if (error) return null; // before 0089
  return data ?? null;
}

export async function loadCoachStripeByAccount(
  account: string,
): Promise<CoachStripe | null> {
  const db = adminClient();
  if (!db) return null;
  const { data, error } = await db
    .from("coach_stripe")
    .select("*")
    .eq("account_id", account)
    .maybeSingle<CoachStripe>();
  return error ? null : (data ?? null);
}

/**
 * Where a coach's clients pay. The owner's business (or an app with no businesses yet) pays into the platform
 * account (account null). Any other business only once its own Stripe account is connected and can take cards.
 */
export async function coachPayAccount(
  coachId: string | null | undefined,
): Promise<{ on: boolean; account: string | null }> {
  const db = adminClient();
  if (!coachId || !db) return { on: true, account: null };
  const { data: coach } = await db
    .from("coaches")
    .select("is_owner")
    .eq("id", coachId)
    .maybeSingle<{ is_owner: boolean }>();
  if (!coach || coach.is_owner) return { on: true, account: null };
  const cs = await loadCoachStripe(coachId);
  return cs?.charges_enabled
    ? { on: true, account: cs.account_id }
    : { on: false, account: null };
}

/** Is this Stripe account the one connected by the business this client belongs to? Stops one coach's account touching another's clients. */
export async function accountIsClientsCoach(
  clientId: string,
  account: string,
): Promise<boolean> {
  const db = adminClient();
  if (!db) return false;
  const { data: p } = await db
    .from("profiles")
    .select("coach_id")
    .eq("id", clientId)
    .maybeSingle<{ coach_id: string | null }>();
  if (!p?.coach_id) return false;
  const cs = await loadCoachStripe(p.coach_id);
  return cs?.account_id === account;
}

type StripeAccount = {
  id: string;
  charges_enabled?: boolean;
  details_submitted?: boolean;
  business_profile?: { name?: string | null } | null;
  settings?: { dashboard?: { display_name?: string | null } } | null;
  email?: string | null;
};

/** Saves Stripe's latest word on an account (can it take cards yet, its name). */
export async function refreshAccount(accountId: string, acct?: StripeAccount) {
  const db = adminClient();
  if (!db) return;
  const a =
    acct ?? (await stripe<StripeAccount>("GET", `accounts/${accountId}`));
  await db
    .from("coach_stripe")
    .update({
      charges_enabled: !!a.charges_enabled,
      details_submitted: !!a.details_submitted,
      business_name:
        (
          a.business_profile?.name ||
          a.settings?.dashboard?.display_name ||
          a.email ||
          ""
        ).slice(0, 120) || null,
    })
    .eq("account_id", accountId);
}

// ---------- connecting (Stripe's OAuth for Standard accounts) ----------

const STATE_TTL = 30 * 60;
const secret = () => `connect:${process.env.STRIPE_SECRET_KEY ?? ""}`;
const b64 = (s: string) => Buffer.from(s).toString("base64url");

/**
 * The "state" sent to Stripe and back: which business is connecting and which address to return to, signed so it
 * can't be changed. Stripe always returns to the one platform address registered in Stripe, so the coach's own
 * sign-in (on their own web address) isn't there to say who they are.
 */
export function signState(coachId: string, origin: string): string {
  const body = b64(
    JSON.stringify({ c: coachId, o: origin, t: Math.floor(Date.now() / 1000) }),
  );
  const sig = createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readState(
  state: string | null,
): { coachId: string; origin: string } | null {
  if (!state) return null;
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret())
    .update(body)
    .digest("base64url");
  if (
    sig.length !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    return null;
  try {
    const v = JSON.parse(Buffer.from(body, "base64url").toString()) as {
      c: string;
      o: string;
      t: number;
    };
    if (!/^[0-9a-f-]{36}$/i.test(v.c) || !/^https?:\/\/[^/]+$/.test(v.o))
      return null;
    if (Math.floor(Date.now() / 1000) - v.t > STATE_TTL) return null;
    return { coachId: v.c, origin: v.o };
  } catch {
    return null;
  }
}

/** The single return address registered in Stripe's Connect settings. */
export const connectReturnUrl = () =>
  `${siteUrl().replace(/\/$/, "")}/api/stripe/connect`;

export function authorizeUrl(
  state: string,
  email?: string | null,
  businessName?: string | null,
): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: process.env.STRIPE_CONNECT_CLIENT_ID ?? "",
    scope: "read_write",
    redirect_uri: connectReturnUrl(),
    state,
  });
  if (email) q.set("stripe_user[email]", email);
  if (businessName) q.set("stripe_user[business_name]", businessName);
  return `https://connect.stripe.com/oauth/authorize?${q.toString()}`;
}

async function connectPost<T>(
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const res = await fetch(`https://connect.stripe.com/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
    cache: "no-store",
  });
  const json = (await res.json()) as T & {
    error?: string;
    error_description?: string;
  };
  if (!res.ok)
    throw new Error(
      `Stripe ${path}: ${json.error_description ?? json.error ?? res.status}`,
    );
  return json;
}

/** Swaps Stripe's one-time code for the coach's account id and saves it to their business. */
export async function finishConnect(
  coachId: string,
  code: string,
): Promise<{ ok: true } | { ok: false; why: string }> {
  const db = adminClient();
  if (!db) return { ok: false, why: "setup" };
  const tok = await connectPost<{ stripe_user_id: string; livemode: boolean }>(
    "oauth/token",
    { grant_type: "authorization_code", code },
  );
  const account = tok.stripe_user_id;
  const { data: taken } = await db
    .from("coach_stripe")
    .select("coach_id")
    .eq("account_id", account)
    .maybeSingle<{ coach_id: string }>();
  if (taken && taken.coach_id !== coachId) return { ok: false, why: "taken" };
  const before = await loadCoachStripe(coachId);
  const { error } = await db
    .from("coach_stripe")
    .upsert(
      {
        coach_id: coachId,
        account_id: account,
        livemode: !!tok.livemode,
        connected_at: new Date().toISOString(),
      },
      { onConflict: "coach_id" },
    );
  if (error) {
    console.error("[connect] save", error);
    return { ok: false, why: "save" };
  }
  // A different account from last time: the old products and prices live in the old one, so start fresh.
  if (before && before.account_id !== account) {
    await db
      .from("packages")
      .update({
        stripe_product_id: null,
        stripe_price_monthly: null,
        stripe_price_monthly_key: null,
        stripe_price_upfront: null,
        stripe_price_upfront_key: null,
        stripe_account: null,
      })
      .eq("coach_id", coachId);
  }
  try {
    await refreshAccount(account);
  } catch (e) {
    console.error("[connect] account check", e);
  }
  return { ok: true };
}

/** Disconnects the coach's account from the platform. Their Stripe account and anything in it stay theirs. */
export async function disconnect(coachId: string) {
  const db = adminClient();
  const cs = await loadCoachStripe(coachId);
  if (!db || !cs) return;
  try {
    await connectPost("oauth/deauthorize", {
      client_id: process.env.STRIPE_CONNECT_CLIENT_ID ?? "",
      stripe_user_id: cs.account_id,
    });
  } catch (e) {
    // Already disconnected on Stripe's side is fine: forget it here either way.
    console.error("[connect] deauthorize", e);
  }
  await db.from("coach_stripe").delete().eq("coach_id", coachId);
  await stopCardBilling(coachId);
}

/**
 * Once an account is disconnected the app stops hearing about renewals, so nobody must be paused for a payment it
 * can't see: their card clients move to "not managed in the app". Payments already set up carry on in Stripe.
 */
async function stopCardBilling(coachId: string) {
  const db = adminClient();
  if (!db) return;
  const { data: clients } = await db
    .from("profiles")
    .select("id")
    .eq("coach_id", coachId)
    .eq("role", "client");
  const ids = (clients ?? []).map((c) => c.id as string);
  if (!ids.length) return;
  const { data: moved } = await db
    .from("client_billing")
    .update({ method: "none" })
    .in("client_id", ids)
    .eq("method", "card")
    .select("client_id");
  if (moved?.length)
    await db
      .from("billing_events")
      .insert(
        moved.map((m) => ({
          client_id: m.client_id,
          what: "Stripe disconnected: payments no longer managed in the app",
        })),
      );
}

/** The coach disconnected the platform from inside Stripe. */
export async function forgetAccount(accountId: string) {
  const cs = await loadCoachStripeByAccount(accountId);
  const db = adminClient();
  if (!db || !cs) return;
  await db.from("coach_stripe").delete().eq("account_id", accountId);
  await stopCardBilling(cs.coach_id);
}

/**
 * Stripe's own billing page in a coach's account needs a set-up there. Uses theirs if they have one, otherwise
 * makes a simple one: change card, see receipts, cancel.
 */
export async function portalConfigFor(
  account: string,
): Promise<string | undefined> {
  const list = await stripe<{
    data: { id: string; is_default: boolean; active: boolean }[];
  }>("GET", "billing_portal/configurations", { limit: 10 }, account);
  const found =
    list.data.find((c) => c.is_default && c.active) ??
    list.data.find((c) => c.active);
  if (found) return found.id;
  const made = await stripe<{ id: string }>(
    "POST",
    "billing_portal/configurations",
    {
      features: {
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    },
    account,
  );
  return made.id;
}
