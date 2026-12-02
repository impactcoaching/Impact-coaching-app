import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { TrialEnd } from "../TrialHome";
import { switchToSelfGuided } from "@/app/actions/self-guided";
import { SELF_GUIDED } from "@/lib/self-guided";
import { SelfGuidedUpgrade } from "./SelfGuidedUpgrade";
import { COACH_NAME, HE } from "@/lib/brand";

const SELF_NOTE: Record<string, string> = {
  health: `Because of your health or injury answers, ${COACH_NAME} will check self-guided is right for you before you switch. You'll get a message once ${HE}'s confirmed. Nothing is charged until then.`,
  competitor: `With a show coming up, you'll want ${COACH_NAME}'s eyes on your prep, so Prep coaching is the one for you.`,
  needs_adam: `From your answers, ${COACH_NAME} will check your plan before you switch to self-guided. You'll get a message once ${HE}'s confirmed. Nothing is charged until then.`,
  error: "Something went wrong. Please try again.",
};

export default async function JoinCoachingPage({ searchParams }: { searchParams: Promise<{ self?: string; ask?: string }> }) {
  const { supabase, profile, readOnly } = await requireClientView();
  const { self, ask } = await searchParams;
  if (profile.status === "self_guided")
    return (
      <>
        <Link href="/app" className="small">
          ← Home
        </Link>
        <SelfGuidedUpgrade supabase={supabase} profile={profile} ask={ask} readOnly={readOnly} />
      </>
    );
  return (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <TrialEnd supabase={supabase} profile={profile} />
      {profile.status === "trial" ? (
        <div className="card">
          <span className="eyebrow">Or on your own</span>
          <h2>Self-guided, £{SELF_GUIDED.monthly} a month</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Keep your plan and the app, with calories, steps and cardio that adjust from a check-in every 2 weeks. No one-to-one time with {COACH_NAME}. Cancel any time.
          </p>
          {self && SELF_NOTE[self] ? <p className="alert small">{SELF_NOTE[self]}</p> : null}
          {readOnly ? null : (
            <form action={switchToSelfGuided}>
              <button className="btn">Go self-guided</button>
            </form>
          )}
        </div>
      ) : null}
    </>
  );
}
