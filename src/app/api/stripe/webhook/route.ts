// Stripe tells the app when a self-guided subscription starts, renews, fails or is cancelled.
// Each message is checked against STRIPE_WEBHOOK_SECRET before anything is saved.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { stripe, verifyStripeSignature, type StripeSubscription } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const iso = (s: number | null | undefined) => (s ? new Date(s * 1000).toISOString() : null);
const KNOWN = new Set(["incomplete", "incomplete_expired", "trialing", "active", "past_due", "unpaid", "canceled", "paused"]);
const UUID = /^[0-9a-f-]{36}$/i;

async function saveSubscription(sub: StripeSubscription, clientHint?: string | null) {
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  // Find whose it is: the subscription id we stored, else the client id we put on it at checkout.
  const { data: found } = await db.from("subscriptions").select("client_id, past_due_since, status").eq("stripe_subscription_id", sub.id).maybeSingle();
  const clientId = found?.client_id ?? (UUID.test(sub.metadata?.client_id ?? "") ? sub.metadata!.client_id : clientHint && UUID.test(clientHint) ? clientHint : null);
  if (!clientId) return;
  const { data: row } = found ? { data: found } : await db.from("subscriptions").select("client_id, past_due_since, status").eq("client_id", clientId).maybeSingle();
  const status = KNOWN.has(sub.status) ? sub.status : "incomplete";
  const failing = status === "past_due" || status === "unpaid";
  const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  await db.from("subscriptions").upsert(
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
    },
    { onConflict: "client_id" },
  );
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Not set up" }, { status: 503 });
  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) return NextResponse.json({ error: "Bad signature" }, { status: 400 });

  let event: { type: string; data: { object: Record<string, unknown> } };
  try {
    event = JSON.parse(payload);
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }
  try {
    const obj = event.data.object;
    if (event.type === "checkout.session.completed" && obj.mode === "subscription" && typeof obj.subscription === "string") {
      // Fetch the subscription itself, so what's saved is Stripe's current state.
      const sub = await stripe<StripeSubscription>("GET", `subscriptions/${obj.subscription}`);
      await saveSubscription(sub, typeof obj.client_reference_id === "string" ? obj.client_reference_id : null);
    } else if (event.type.startsWith("customer.subscription.")) {
      await saveSubscription(obj as unknown as StripeSubscription);
    } else if (event.type === "invoice.payment_failed" || event.type === "invoice.paid") {
      // Older Stripe API versions put the subscription on the invoice, newer ones under parent.
      const parent = obj.parent as { subscription_details?: { subscription?: string } } | undefined;
      const subId = typeof obj.subscription === "string" ? obj.subscription : parent?.subscription_details?.subscription;
      if (subId) await saveSubscription(await stripe<StripeSubscription>("GET", `subscriptions/${subId}`));
    }
  } catch (err) {
    console.error("[stripe-webhook]", event.type, err);
    // A 500 makes Stripe try again later.
    return NextResponse.json({ error: "Couldn't save" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
