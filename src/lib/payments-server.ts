// Server-side helpers for coaching payments (0068). Before that SQL there are no tables: everything reads as
// "not in the app", so nobody is ever paused.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";
import { paymentState, type Billing, type CoachingSub, type Package, type PayState } from "@/lib/payments";

const SUB_COLS = "status, past_due_since, current_period_end, cancel_at_period_end, stripe_subscription_id, stripe_customer_id, package_id, choice";

/** A coached client's package, payment set-up and coaching subscription, and where that leaves them. */
export async function loadClientPayment(supabase: SupabaseClient, clientId: string, today: string) {
  const { data: billing, error } = await supabase.from("client_billing").select("*").eq("client_id", clientId).maybeSingle();
  if (error || !billing)
    return {
      ready: !error,
      billing: null,
      pkg: null,
      sub: null,
      state: { state: "none" } as PayState,
    };
  const b = billing as Billing;
  const [{ data: sub }, { data: pkg }] = await Promise.all([
    supabase.from("subscriptions").select(SUB_COLS).eq("client_id", clientId).not("package_id", "is", null).maybeSingle(),
    b.package_id ? supabase.from("packages").select("*").eq("id", b.package_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    ready: true,
    billing: b,
    pkg: (pkg as Package | null) ?? null,
    sub: (sub as CoachingSub | null) ?? null,
    state: paymentState(b, sub as CoachingSub | null, today, (pkg as Package | null)?.kind === "fixed"),
  };
}

export type PaymentRow = {
  id: string;
  full_name: string | null;
  status: string;
  billing: Billing | null;
  sub: CoachingSub | null;
  pkg: Package | null;
  state: PayState;
};

/** Every coached client with their payment state, for the coach's Payments page and Dashboard. */
export async function loadPaymentRows(supabase: SupabaseClient, today: string): Promise<{ ready: boolean; rows: PaymentRow[]; packages: Package[] }> {
  const { data: packages, error } = await supabase.from("packages").select("*").order("sort").order("created_at");
  if (error) return { ready: false, rows: [], packages: [] };
  const [{ data: clients }, { data: billing }, { data: subs }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").in("status", ["active", "paused", "pending"]).order("full_name"),
    supabase.from("client_billing").select("*"),
    supabase.from("subscriptions").select(`client_id, ${SUB_COLS}`).not("package_id", "is", null),
  ]);
  const pk = new Map(((packages ?? []) as Package[]).map((p) => [p.id, p]));
  const bm = new Map(((billing ?? []) as Billing[]).map((b) => [b.client_id, b]));
  const sm = new Map(((subs ?? []) as (CoachingSub & { client_id: string })[]).map((s) => [s.client_id, s]));
  const rows = (
    (clients ?? []) as {
      id: string;
      full_name: string | null;
      status: string;
    }[]
  )
    // Pending sign-ups show only once they've claimed a spot on a fixed-term package (0077).
    .filter((c) => c.status !== "pending" || bm.has(c.id))
    .map((c) => {
    const b = bm.get(c.id) ?? null;
    const s = sm.get(c.id) ?? null;
    const p = b?.package_id ? (pk.get(b.package_id) ?? null) : null;
    return {
      ...c,
      billing: b,
      sub: s,
      pkg: p,
      state: paymentState(b, s, today, p?.kind === "fixed"),
    };
  });
  return { ready: true, rows, packages: (packages ?? []) as Package[] };
}

/**
 * The Stripe price for a package and choice, made the first time it's needed (and again if the amount changes,
 * so clients already paying keep their old price). Uses the server key: clients can't write packages.
 */
export async function stripePriceFor(pkg: Package, choice: "monthly" | "upfront"): Promise<string> {
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  const { data: row } = await db
    .from("packages")
    .select("stripe_product_id, stripe_price_monthly, stripe_price_monthly_key, stripe_price_upfront, stripe_price_upfront_key")
    .eq("id", pkg.id)
    .single();
  const upfront = choice === "upfront" && pkg.upfront_months && pkg.upfront_amount;
  if (pkg.kind === "fixed" || !pkg.monthly_amount) throw new Error("A fixed-term package is paid once, not monthly");
  const amount = upfront ? pkg.upfront_amount! : pkg.monthly_amount;
  const months = upfront ? pkg.upfront_months! : 1;
  const key = `${pkg.currency}:${amount}:${months}`;
  const priceCol = upfront ? "stripe_price_upfront" : "stripe_price_monthly";
  const r = (row ?? {}) as Record<string, string | null>;
  if (r[priceCol] && r[`${priceCol}_key`] === key) return r[priceCol]!;

  let product = r.stripe_product_id;
  if (!product) {
    product = (
      await stripe<{ id: string }>("POST", "products", {
        name: pkg.name,
        metadata: { package_id: pkg.id, kind: "coaching" },
      })
    ).id;
    await db.from("packages").update({ stripe_product_id: product }).eq("id", pkg.id);
  }
  const price = await stripe<{ id: string }>("POST", "prices", {
    product,
    currency: pkg.currency,
    unit_amount: amount,
    recurring: { interval: "month", interval_count: months },
    nickname: upfront ? `${pkg.name}, ${months} months upfront` : `${pkg.name}, monthly`,
    metadata: { package_id: pkg.id, choice },
  });
  await db
    .from("packages")
    .update({ [priceCol]: price.id, [`${priceCol}_key`]: key })
    .eq("id", pkg.id);
  return price.id;
}

/** Keeps the Stripe product's name in step when the coach renames a package. Best effort. */
export async function renameStripeProduct(productId: string | null | undefined, name: string) {
  if (!productId || !process.env.STRIPE_SECRET_KEY) return;
  try {
    await stripe("POST", `products/${productId}`, { name });
  } catch (e) {
    console.error("[stripe-product-rename]", e);
  }
}

/** The page to pay an outstanding invoice on, if there is one (after a failed payment). */
export async function openInvoiceUrl(subscriptionId: string): Promise<string | null> {
  try {
    const sub = await stripe<{ latest_invoice: string | null }>("GET", `subscriptions/${subscriptionId}`);
    if (!sub.latest_invoice) return null;
    const inv = await stripe<{
      status: string;
      hosted_invoice_url: string | null;
    }>("GET", `invoices/${sub.latest_invoice}`);
    return inv.status === "open" ? inv.hosted_invoice_url : null;
  } catch (e) {
    console.error("[stripe-invoice]", e);
    return null;
  }
}
