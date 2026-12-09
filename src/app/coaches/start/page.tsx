import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { getBrand } from "@/lib/brand-server";
import { PLATFORM_DOMAIN } from "@/lib/brand";
import { COACH_PLAN } from "@/lib/coach-billing";
import { coachYearlyReady } from "@/lib/coach-billing-server";
import { StartForm } from "./StartForm";

export const metadata: Metadata = { title: "Start your free month | For coaches", robots: { index: false, follow: true } };

// Coach sign-up (0080), on the main web address only. Their own app comes at <slug>.<platform>.
export default async function CoachStart() {
  const { IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) notFound();
  return (
    <main className="narrow no-play">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="FOR COACHES" href="/coaches" />
        <Link href="/login" className="small">
          Sign in
        </Link>
      </div>
      <span className="eyebrow" style={{ marginTop: 16 }}>
        First month free
      </span>
      <h1>
        Your own app<span>in five minutes</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        Your name, colours and logo, at your own web address. First month free, then NZ${COACH_PLAN.monthlyNzd} a month{coachYearlyReady() ? `, or NZ$${COACH_PLAN.yearlyNzd.toLocaleString("en-NZ")} a year paid upfront` : ""}. Cancel any time.
      </p>
      <StartForm platform={PLATFORM_DOMAIN} price={COACH_PLAN.monthlyNzd} yearly={coachYearlyReady() ? COACH_PLAN.yearlyNzd : null} />
    </main>
  );
}
