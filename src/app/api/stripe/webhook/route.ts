// Stripe tells the app when a fixed-term package is paid, or a subscription starts, renews, fails or is cancelled.
// Each message is checked against STRIPE_WEBHOOK_SECRET before anything is saved.
import { NextResponse } from "next/server";
import { stripe, verifyStripeSignature, type StripeSubscription } from "@/lib/stripe";
import { saveFixedPayment, saveSubscription, syncReason, type CheckoutSession } from "@/lib/subscription-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    } else if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && obj.mode === "payment") {
      // A fixed-term package paid once (0077).
      await saveFixedPayment(obj as unknown as CheckoutSession);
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
    // The reason shows in Stripe's Event deliveries, so a failure can be fixed without digging through logs.
    return NextResponse.json({ error: "Couldn't save", reason: syncReason(err) }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
