// Coach businesses: setting one up after sign-up, keeping its Stripe subscription in step, and adding its
// web address in Vercel. Server only: uses the service key (lib/supabase/admin.ts) and Stripe's secret key.
import { adminClient } from "@/lib/supabase/admin";
import { OWNER_SLUG, PLATFORM_DOMAIN } from "@/lib/brand";
import { AGREEMENT_VERSION, RESERVED_SLUGS, SLUG_RE, statusFromStripe, type CoachBillingRow } from "@/lib/coach-billing";
import { stripe, type StripeSubscription } from "@/lib/stripe";

const iso = (s: number | null | undefined) => (s ? new Date(s * 1000).toISOString() : null);
const UUID = /^[0-9a-f-]{36}$/i;

export const BILLING_COLUMNS =
  "id, is_owner, status, slug, billing_status, trial_ends_at, current_period_end, cancel_at_period_end, past_due_since, stripe_customer_id, trial_used";

/** Card payments for coaches need the secret key and the NZ$109 monthly price made in Stripe. */
export const coachStripeReady = () => !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_PRICE_COACH;
/** Paying 12 months upfront is offered once its price is made in Stripe too. */
export const coachYearlyReady = () => coachStripeReady() && !!process.env.STRIPE_PRICE_COACH_ANNUAL;

/** Is this web address free? Checked again when the business is made, in case two people pick it at once. */
export async function slugFree(slug: string): Promise<boolean | null> {
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) return false;
  const db = adminClient();
  if (!db) return null;
  const { data, error } = await db.from("coaches").select("id").eq("slug", slug).maybeSingle();
  if (error) return null;
  return !data;
}

export async function loadCoachBilling(coachId: string | null | undefined): Promise<CoachBillingRow | null> {
  if (!coachId) return null;
  const db = adminClient();
  if (!db) return null;
  // billing_interval arrives with 0083; before that, read without it (monthly).
  const first = await db.from("coaches").select(`${BILLING_COLUMNS}, billing_interval`).eq("id", coachId).maybeSingle<CoachBillingRow>();
  if (!first.error) return first.data ?? null;
  const { data } = await db.from("coaches").select(BILLING_COLUMNS).eq("id", coachId).maybeSingle<CoachBillingRow>();
  return data ?? null;
}

type NewCoach = { userId: string; email: string; fullName: string; businessName: string; slug: string; agreementVersion?: string };

/**
 * Makes the coach's own business, once their email is confirmed: a coaches row (their id), with their name on the
 * branding, then makes their account its coach. Safe to call twice. Returns the web address it got.
 */
export async function createCoachBusiness(c: NewCoach): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  const db = adminClient();
  if (!db) return { ok: false, error: "The app isn't set up for coach sign-ups yet (SUPABASE_SERVICE_ROLE_KEY)." };
  const { data: existing } = await db.from("coaches").select("id, slug").eq("id", c.userId).maybeSingle<{ id: string; slug: string | null }>();
  let slug = existing?.slug ?? c.slug;
  if (!existing) {
    // Someone took the address in the meantime: add a short number, they can ask for a change later.
    if (!(await slugFree(slug))) slug = `${slug.slice(0, 26)}-${Math.floor(100 + Math.random() * 900)}`;
    const first = c.fullName.trim().split(/\s+/)[0] || null;
    const { error } = await db.from("coaches").insert({
      id: c.userId,
      name: c.businessName,
      slug,
      status: "trial",
      brand_name: c.businessName.slice(0, 60),
      coach_first_name: first?.slice(0, 40) ?? null,
      coach_full_name: c.fullName.trim().slice(0, 80) || null,
      contact_email: c.email.toLowerCase(),
      currency: "nzd",
      agreement_version: c.agreementVersion ?? AGREEMENT_VERSION,
      agreement_accepted_at: new Date().toISOString(),
    });
    if (error) {
      console.error("[coach-signup] coaches insert", error);
      return { ok: false, error: error.code === "42703" || error.code === "PGRST204" ? "Run 0080_coach_signup.sql in Supabase first." : "Couldn't set up your business. Please try again." };
    }
  }
  // Their account becomes the business's coach. coach_id first, so 0078's trigger doesn't put them in the owner's.
  const { error: pe } = await db.from("profiles").update({ coach_id: c.userId, role: "coach", status: "active" }).eq("id", c.userId);
  if (pe) {
    console.error("[coach-signup] profile update", pe);
    return { ok: false, error: "Couldn't finish setting up your account. Please try again." };
  }
  await addVercelDomain(`${slug}.${PLATFORM_DOMAIN}`, c.businessName);
  return { ok: true, slug };
}

/**
 * Adds the coach's address to the Vercel project, so it gets its own certificate. Needs VERCEL_API_TOKEN and
 * VERCEL_PROJECT_ID (and VERCEL_TEAM_ID for a team), plus a wildcard CNAME for *.<platform> at the domain registrar.
 * Without them, it puts a task on the platform owner's list to add the address by hand.
 */
export async function addVercelDomain(domain: string, businessName: string) {
  const token = process.env.VERCEL_API_TOKEN;
  const project = process.env.VERCEL_PROJECT_ID;
  if (token && project) {
    try {
      const team = process.env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}` : "";
      const res = await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(project)}/domains${team}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: domain }),
      });
      // 409: already added.
      if (res.ok || res.status === 409) return;
      console.error("[vercel-domain]", res.status, (await res.text()).slice(0, 200));
    } catch (e) {
      console.error("[vercel-domain]", e);
    }
  }
  const db = adminClient();
  if (!db) return;
  const { data: owner } = await db.from("coaches").select("id").eq("is_owner", true).maybeSingle<{ id: string }>();
  if (!owner) return;
  const today = new Date().toISOString().slice(0, 10);
  await db.from("coach_tasks").insert({
    coach_id: owner.id,
    title: `Add ${domain} in Vercel (new coach: ${businessName})`,
    note: "Vercel > impactcoaching-app > Settings > Domains > Add. Set VERCEL_API_TOKEN and VERCEL_PROJECT_ID to do this automatically.",
    due_on: today,
  });
}

/** Saves a coach's Stripe subscription onto their business. Called from the webhook and on return from checkout. */
export async function saveCoachSubscription(sub: StripeSubscription) {
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  const hint = sub.metadata?.coach_id;
  const { data: found } = await db.from("coaches").select("id, status, past_due_since, stripe_subscription_id, billing_status").eq("stripe_subscription_id", sub.id).maybeSingle();
  const coachId = found?.id ?? (hint && UUID.test(hint) ? hint : null);
  if (!coachId) return;
  const row = found ?? (await db.from("coaches").select("id, status, past_due_since, stripe_subscription_id, billing_status").eq("id", coachId).maybeSingle()).data;
  if (!row) return;
  // An old, ended subscription must not overwrite the live one.
  const live = (s: string | null | undefined) => s === "trialing" || s === "active" || s === "past_due" || s === "unpaid";
  if (row.stripe_subscription_id && row.stripe_subscription_id !== sub.id && !live(sub.status) && live(row.billing_status)) return;
  const failing = sub.status === "past_due" || sub.status === "unpaid";
  const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  const iv = sub.items?.data?.[0]?.price?.recurring?.interval;
  const interval = iv === "year" || iv === "month" ? iv : null;
  const fields = {
      stripe_customer_id: sub.customer,
      stripe_subscription_id: sub.id,
      billing_status: sub.status,
      status: statusFromStripe(sub.status, row.status),
      trial_ends_at: iso(sub.trial_end),
      current_period_end: iso(periodEnd),
      cancel_at_period_end: !!sub.cancel_at_period_end,
      past_due_since: failing ? (row.past_due_since ?? new Date().toISOString()) : null,
      ...(sub.trial_end ? { trial_used: true } : {}),
  };
  let { error } = await db
    .from("coaches")
    .update({ ...fields, ...(interval ? { billing_interval: interval } : {}) })
    .eq("id", coachId);
  // Before 0083 there's no billing_interval column: save the rest.
  if (error && interval && /billing_interval/.test(error.message)) ({ error } = await db.from("coaches").update(fields).eq("id", coachId));
  if (error) throw new Error(`coaches update: ${error.message}`);
}

/** The web address a business's app lives at, e.g. "https://northside.impactcoachingapp.com". */
export async function businessAddress(coachId: string): Promise<string | null> {
  const db = adminClient();
  if (!db) return null;
  const { data } = await db.from("coaches").select("is_owner, slug, custom_domain").eq("id", coachId).maybeSingle<{ is_owner: boolean; slug: string | null; custom_domain: string | null }>();
  if (!data) return null;
  if (data.custom_domain) return `https://${data.custom_domain}`;
  if (data.is_owner && (data.slug ?? OWNER_SLUG)) return `https://${data.slug ?? OWNER_SLUG}.${PLATFORM_DOMAIN}`;
  if (data.is_owner || !data.slug) return (process.env.NEXT_PUBLIC_SITE_URL ?? `https://${PLATFORM_DOMAIN}`).replace(/\/+$/, "");
  return `https://${data.slug}.${PLATFORM_DOMAIN}`;
}

/** Back from Stripe's checkout: save the subscription now, so the app doesn't wait for the webhook. */
export async function syncCoachCheckout(sessionId: string, coachId: string) {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return;
  try {
    const s = await stripe<{ subscription: string | null; client_reference_id: string | null }>("GET", `checkout/sessions/${sessionId}`);
    if (!s.subscription || s.client_reference_id !== coachId) return;
    await saveCoachSubscription(await stripe<StripeSubscription>("GET", `subscriptions/${s.subscription}`));
  } catch (err) {
    console.error("[coach-checkout-sync]", err);
  }
}

/**
 * Card payments from clients (packages, 0068) go through the platform owner's Stripe account, so for now only
 * the owner's business can take them. Other coaches keep taking payments their own way until each can connect
 * their own Stripe account (Stripe Connect). No coaches row (single-business app) counts as the owner.
 */
export async function cardPaymentsOn(coachId: string | null | undefined): Promise<boolean> {
  const b = await loadCoachBilling(coachId);
  return !b || b.is_owner;
}
