import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { TrialEnd } from "../TrialHome";
import { switchToSelfGuided } from "@/app/actions/self-guided";
import { SELF_GUIDED } from "@/lib/self-guided";

const SELF_NOTE: Record<string, string> = {
  health: "Because of your health answers, self-guided isn't the right fit. Coaching with Adam is the way to go.",
  competitor: "With a show coming up, you'll want Adam's eyes on your prep, so Prep coaching is the one for you.",
  needs_adam: "From your answers, Adam needs to set your plan himself, so coaching is the way to go.",
  error: "Something went wrong. Please try again.",
};

export default async function JoinCoachingPage({ searchParams }: { searchParams: Promise<{ self?: string }> }) {
  const { supabase, profile, readOnly } = await requireClientView();
  const { self } = await searchParams;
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
            Keep your plan and the app, with calories, steps and cardio that adjust from a check-in every 2 weeks. No one-to-one time with Adam. Cancel any time.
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
