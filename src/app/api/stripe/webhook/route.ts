// Stripe tells the app when a self-guided subscription starts, renews, fails or is cancelled.
// Each message is checked against STRIPE_WEBHOOK_SECRET before anything is saved.
import { NextResponse } from "next/server";
import { stripe, verifyStripeSignature, type StripeSubscription } from "@/lib/stripe";
import { saveSubscription, syncReason } from "@/lib/subscription-sync";
import { adminClient } from "@/lib/supabase/admin";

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
    const meta = (obj.metadata ?? {}) as Record<string, string | undefined>;
    if (event.type === "checkout.session.completed" && obj.mode === "payment" && meta.kind === "session_pack" && obj.payment_status === "paid") {
      // In-person sessions paid by card (0095): mark that row paid.
      const admin = adminClient();
      if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");
      const { error } = await admin
        .from("session_packs")
        .update({ paid_at: new Date().toISOString(), stripe_session_id: typeof obj.id === "string" ? obj.id : null })
        .eq("id", meta.entry ?? "")
        .eq("client_id", meta.client_id ?? "")
        .is("paid_at", null);
      if (error) throw error;
    } else if (event.type === "checkout.session.completed" && obj.mode === "subscription" && typeof obj.subscription === "string") {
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
    // The reason shows in Stripe's Event deliveries, so a failure can be fixed without digging through logs.
    return NextResponse.json({ error: "Couldn't save", reason: syncReason(err) }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
