import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { loadPtPrices } from "@/lib/in-person-server";
import { stripeKeyReady } from "@/lib/stripe";
import { describePackage, type Package } from "@/lib/payments";
import { OnboardWizard } from "./OnboardWizard";

/** Onboard a client: consult, the sign-up questions, and options for in person, online or both (0095). */
export default async function OnboardPage() {
  const { supabase, profile } = await requireCoach();
  const { IS_IMPACT, CURRENCY } = await getBrand();
  const [prices, { data: pkgs }, { error: notReady }] = await Promise.all([
    loadPtPrices(supabase),
    supabase.from("packages").select("*").eq("active", true).order("sort"),
    supabase.from("client_settings").select("coaching").limit(1),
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
          // Card payments for sessions go to the platform's Stripe account, so only the owner business takes them for now.
          cardOk={IS_IMPACT && stripeKeyReady()}
          packages={((pkgs ?? []) as Package[]).map((p) => ({ id: p.id, line: describePackage(p) }))}
          tz={profile.time_zone}
        />
      )}
    </>
  );
}
