// "Connect Stripe" on the coach's Payments page: off to Stripe to sign in (or make an account) and allow the
// connection. Stripe sends them back to /api/stripe/connect, which saves it and returns them here.
import { NextResponse } from "next/server";
import { requireCoach } from "@/lib/auth";
import { siteOrigin } from "@/lib/brand-server";
import { authorizeUrl, connectReady, signState } from "@/lib/stripe-connect";
import { loadCoachBilling } from "@/lib/coach-billing-server";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, profile } = await requireCoach();
  const origin = await siteOrigin();
  const back = (q: string) =>
    NextResponse.redirect(`${origin}/coach/payments?connect=${q}`, 303);
  if (!connectReady() || !profile.coach_id) return back("setup");
  const billing = await loadCoachBilling(profile.coach_id);
  if (!billing || billing.is_owner) return back("owner");
  const { data: coach } = (await adminClient()
    ?.from("coaches")
    .select("name")
    .eq("id", profile.coach_id)
    .maybeSingle<{ name: string | null }>()) ?? { data: null };
  return NextResponse.redirect(
    authorizeUrl(signState(profile.coach_id, origin), user.email, coach?.name),
    303,
  );
}
