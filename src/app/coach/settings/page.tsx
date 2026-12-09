import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadBusinessLimits, loadCoachFeatures, loadFeatures } from "@/lib/features-server";
import { FEATURE_GROUPS, type FeatureKey } from "@/lib/features";
import { CoachFeatureSwitches } from "@/components/FeatureSwitches";
import { TwoStepSettings } from "@/components/TwoStep";

export default async function CoachSettings({ searchParams }: { searchParams: Promise<{ twostep?: string }> }) {
  const { supabase, user } = await requireCoach();
  const sp = await searchParams;
  const [f, { ready }, { data: backup }, limits] = await Promise.all([
    loadFeatures(supabase),
    loadCoachFeatures(supabase),
    // Before 0076 is run the table isn't there; that just reads as "no backup codes".
    supabase.from("mfa_backup_codes").select("code_hashes").eq("user_id", user.id).maybeSingle<{ code_hashes: string[] }>(),
    loadBusinessLimits(supabase),
  ]);
  // Switched off for this account by the platform (0081): shown greyed out, can't be turned on here.
  const locked = FEATURE_GROUPS.flatMap((g) => g.items as readonly { key: FeatureKey; label: string }[]).filter((i) => limits.off[i.key] === false);
  const factors = (user.factors ?? [])
    .filter((x) => x.factor_type === "totp" && x.status === "verified")
    .map((x) => ({ id: x.id, name: x.friendly_name ?? "Authenticator", added: new Date(x.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) }));
  return (
    <>
      <Link href="/coach/settings/branding" className="card row" style={{ justifyContent: "space-between", textDecoration: "none", color: "inherit" }}>
        <span>
          <b>Branding</b>
          <br />
          <span className="muted small">Your name, colour, logo and app icon</span>
        </span>
        <span aria-hidden>›</span>
      </Link>
      <span className="eyebrow" style={{ marginTop: 8 }}>Settings</span>
      <h1>
        Features
        <span>on or off for everyone</span>
      </h1>
      {!ready ? <p className="alert">Run 0075_feature_switches.sql in Supabase to save these.</p> : null}
      <p className="muted small" style={{ margin: 0 }}>
        Off hides it for you and your clients. Nothing is deleted. Set one client differently on their Overview.
      </p>
      {locked.length ? (
        <p className="alert small" style={{ margin: 0 }}>
          Not included in your plan: {locked.map((i) => i.label).join(", ")}. Get in touch if you&apos;d like them.
        </p>
      ) : null}
      <CoachFeatureSwitches initial={f} locked={locked.map((i) => i.key)} />
      <h2 id="two-step" style={{ marginBottom: 0 }}>Two-step sign-in</h2>
      <TwoStepSettings factors={factors} backupLeft={backup ? backup.code_hashes.length : null} justReset={sp.twostep === "reset"} />
    </>
  );
}
