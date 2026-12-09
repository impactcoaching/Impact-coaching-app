import Link from "next/link";
import { PlayNote } from "@/components/PlayNote";
import { requireClientView } from "@/lib/auth";
import { TrialEnd } from "../TrialHome";
import { switchToSelfGuided } from "@/app/actions/self-guided";
import { SELF_GUIDED } from "@/lib/self-guided";
import { SelfGuidedUpgrade } from "./SelfGuidedUpgrade";
import { getBrand } from "@/lib/brand-server";

const selfNote = (COACH_NAME: string, HE: string): Record<string, string> => ({
  health: `Because of your health or injury answers, ${COACH_NAME} will check self-guided is right for you before you switch. You'll get a message once ${HE}'s confirmed. Nothing is charged until then.`,
  competitor: `With a show coming up, you'll want ${COACH_NAME}'s eyes on your prep, so Prep coaching is the one for you.`,
  needs_adam: `From your answers, ${COACH_NAME} will check your plan before you switch to self-guided. You'll get a message once ${HE}'s confirmed. Nothing is charged until then.`,
  error: "Something went wrong. Please try again.",
});

export default async function JoinCoachingPage({ searchParams }: { searchParams: Promise<{ self?: string; ask?: string }> }) {
  const { COACH_NAME, HE, SITE_DOMAIN } = await getBrand();
  const { supabase, profile, readOnly } = await requireClientView();
  const { self, ask } = await searchParams;
  if (profile.status === "self_guided")
    return (
      <>
        <Link href="/app" className="small">
          ← Home
        </Link>
        <PlayNote>Coaching options are on our website. Visit <b>{SITE_DOMAIN}/coaching</b> in your browser, and everything you&apos;ve logged comes with you.</PlayNote>
        <div className="no-play" style={{ display: "contents" }}>
          <SelfGuidedUpgrade supabase={supabase} profile={profile} ask={ask} readOnly={readOnly} />
        </div>
      </>
    );
  return (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <TrialEnd supabase={supabase} profile={profile} />
      {profile.status === "trial" ? (
        <div className="card no-play">
          <span className="eyebrow">Or on your own</span>
          <h2>Self-guided, £{SELF_GUIDED.monthly} a month</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Keep your plan and the app, with calories, steps and cardio that adjust from a check-in every 2 weeks. No one-to-one time with {COACH_NAME}. Cancel any time.
          </p>
          {self && selfNote(COACH_NAME, HE)[self] ? <p className="alert small">{selfNote(COACH_NAME, HE)[self]}</p> : null}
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
