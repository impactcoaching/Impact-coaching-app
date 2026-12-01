import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { syncCheckout } from "@/lib/subscription-sync";

/** Back from Stripe's checkout page: save the subscription now rather than waiting for Stripe's webhook. */
export default async function CheckoutDone({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { user } = await requireProfile();
  const { session_id } = await searchParams;
  let ok = false;
  try {
    ok = !!session_id && (await syncCheckout(session_id, user.id));
  } catch (err) {
    console.error("[checkout-done]", err);
  }
  redirect(ok ? "/app?welcome=self" : "/app/subscribe?pending=1");
}
