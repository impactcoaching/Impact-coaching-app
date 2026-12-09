import Link from "next/link";
import { snoozeUpgrade } from "@/app/actions/upgrade";
import type { UpgradeNudge } from "@/lib/upgrade";
import { getBrand } from "@/lib/brand-server";

const COPY = {
  stall: {
    eyebrow: "Two check-ins, not much change",
    title: "Fancy a fresh pair of eyes?",
    text: "Plateaus are normal, and the app will keep adjusting. But this is where a coach really earns their keep. With coaching I'd look at your logs myself and build your next block around you.",
  },
  time: {
    eyebrow: "10 weeks in",
    title: "Ready for the next step?",
    text: "You've built proper habits. If you'd like a plan built just for you and a weekly video reply from me, coaching's the next step.",
  },
} as const;

/** Self-guided only, now and then (see lib/upgrade.ts). "Not now" hides it for 8 weeks. */
export async function UpgradeCard({ kind, readOnly }: { kind: Exclude<UpgradeNudge, null>; readOnly: boolean }) {
  const { COACH_NAME } = await getBrand();
  const c = COPY[kind];
  return (
    <div className="card plan-main no-play" style={{ gap: 8 }}>
      <span className="eyebrow">{c.eyebrow}</span>
      <h2 style={{ margin: 0 }}>{c.title}</h2>
      <p className="small" style={{ margin: 0 }}>
        {c.text}
      </p>
      <Link href="/app/join-coaching" className={`btn block${kind === "stall" ? " primary" : ""}`}>
        See coaching with {COACH_NAME}
      </Link>
      {readOnly ? null : (
        <form action={snoozeUpgrade} style={{ textAlign: "center" }}>
          <button className="link small" style={{ color: "var(--muted)", fontWeight: 400 }}>
            Not now
          </button>
        </form>
      )}
    </div>
  );
}
