// Stripe, called directly over its API (no extra package). Server only.
// Card details never touch this app: people pay on Stripe's own checkout page.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Card payments for coaching packages need only the secret key (prices are made by the app). */
export function stripeKeyReady() {
  return !!process.env.STRIPE_SECRET_KEY;
}

export function stripeReady() {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_PRICE_SELF_GUIDED;
}

/** Stripe's form encoding, with nested keys like line_items[0][price]. */
function encode(params: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") out.push(...encode(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

/**
 * One call to Stripe's API. `account` is a coach's own connected Stripe account (Stripe Connect, 0089): the call then
 * happens in their account, so the client pays them directly. Left out, it's the platform's own account.
 */
export async function stripe<T = Record<string, unknown>>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  params: Record<string, unknown> = {},
  account?: string | null,
): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  const body = encode(params).join("&");
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" };
  if (account) headers["Stripe-Account"] = account;
  const res = await fetch(`https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`, {
    method,
    headers,
    body: method === "POST" ? body : undefined,
    cache: "no-store",
  });
  const json = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Stripe ${path}: ${json.error?.message ?? res.status}`);
  return json;
}

/** Checks the Stripe-Signature header, so nobody can post a fake "paid" message. */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSeconds = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i), p.slice(i + 1)];
    }),
  );
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const sigs = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

export type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  trial_end: number | null;
  cancel_at_period_end: boolean;
  current_period_end?: number;
  items?: { data?: { current_period_end?: number; price?: { recurring?: { interval?: string } | null } }[] };
  metadata?: Record<string, string>;
};

export const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** Where Stripe sends people back to: the address they're actually using, when it's one of ours (lib/brand-server.ts). */
export async function returnOrigin() {
  const { siteOrigin } = await import("@/lib/brand-server");
  return siteOrigin();
}
