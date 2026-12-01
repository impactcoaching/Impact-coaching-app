import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { syncCheckout, syncFromStripe, syncReason } from "@/lib/subscription-sync";

/** Back from Stripe's checkout page: save the subscription now rather than waiting for Stripe's webhook. */
export default async function CheckoutDone({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { user } = await requireProfile();
  const { session_id } = await searchParams;
  let ok = false;
  let why = session_id ? "" : "no session id on the return link";
  try {
    ok = !!session_id && (await syncCheckout(session_id, user.id));
    if (session_id && !ok) why = "checkout not finished";
  } catch (err) {
    console.error("[checkout-done]", err);
    why = syncReason(err);
  }
  // Backstop: look it up in Stripe by their email.
  if (!ok) {
    const r = await syncFromStripe(user.id, user.email);
    ok = r.ok;
    if (!ok) why = [why, r.why].filter(Boolean).join("; ");
  }
  redirect(ok ? "/app/how-it-works?new=1" : `/app/subscribe?pending=1&why=${encodeURIComponent(why.slice(0, 200))}`);
}
