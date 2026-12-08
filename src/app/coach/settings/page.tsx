import { requireCoach } from "@/lib/auth";
import { loadCoachFeatures, loadFeatures } from "@/lib/features-server";
import { CoachFeatureSwitches } from "@/components/FeatureSwitches";

export default async function CoachSettings() {
  const { supabase } = await requireCoach();
  const [f, { ready }] = await Promise.all([loadFeatures(supabase), loadCoachFeatures(supabase)]);
  return (
    <>
      <span className="eyebrow">Settings</span>
      <h1>
        Features
        <span>on or off for everyone</span>
      </h1>
      {!ready ? <p className="alert">Run 0075_feature_switches.sql in Supabase to save these.</p> : null}
      <p className="muted small" style={{ margin: 0 }}>
        Off hides it for you and your clients. Nothing is deleted. Set one client differently on their Overview.
      </p>
      <CoachFeatureSwitches initial={f} />
    </>
  );
}
