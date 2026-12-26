import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { loadPtPrices } from "@/lib/in-person-server";
import { stripeKeyReady } from "@/lib/stripe";
import { cardPaymentsOn } from "@/lib/coach-billing-server";
import { describePackage, type Package } from "@/lib/payments";
import { OnboardWizard } from "./OnboardWizard";

/** Onboard a client: consult, the sign-up questions, and options for in person, online or both (0095). */
export default async function OnboardPage() {
  const { supabase, profile } = await requireCoach();
  const { CURRENCY } = await getBrand();
  const [prices, { data: pkgs }, { error: notReady }, cardsOn] =
    await Promise.all([
      loadPtPrices(supabase),
      supabase.from("packages").select("*").eq("active", true).order("sort"),
      supabase.from("client_settings").select("coaching").limit(1),
      cardPaymentsOn(profile.coach_id),
    ]);
  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>
        Onboard<span>a client</span>
      </h1>
      {notReady ? (
        <p className="alert" role="alert">
          Run 0095_in_person_clients.sql in Supabase first, then come back.
        </p>
      ) : (
        <OnboardWizard
          prices={prices}
          currency={CURRENCY}
          // The owner's business takes cards in the platform's Stripe account; any other coach once their own is connected (0089).
          cardOk={cardsOn && stripeKeyReady()}
          packages={((pkgs ?? []) as Package[]).map((p) => ({
            id: p.id,
            line: describePackage(p),
          }))}
          tz={profile.time_zone}
        />
      )}
    </>
  );
}
