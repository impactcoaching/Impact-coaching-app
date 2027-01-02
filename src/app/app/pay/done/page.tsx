import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { syncCheckout, syncReason } from "@/lib/subscription-sync";
import { coachPayAccount } from "@/lib/stripe-connect";

/** Back from Stripe's checkout page: save the coaching subscription now rather than waiting for Stripe's webhook. */
export default async function CoachingPaid({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { user, profile } = await requireProfile();
  const { session_id } = await searchParams;
  let ok = false;
  let why = session_id ? "" : "no session id on the return link";
  try {
    ok = !!session_id && (await syncCheckout(session_id, user.id, (await coachPayAccount(profile.coach_id)).account));
    if (session_id && !ok) why = "checkout not finished";
  } catch (err) {
    console.error("[coaching-done]", err);
    why = syncReason(err);
  }
  redirect(ok ? "/app?paid=1" : `/app/pay?pending=1&why=${encodeURIComponent(why.slice(0, 200))}`);
}
