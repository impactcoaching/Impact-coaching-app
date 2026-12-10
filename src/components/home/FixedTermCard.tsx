// Home card for a fixed-term package (0077), e.g. the 10-week shred: pay for the spot, the week you're on, and from
// the carry-on week, an offer to keep going without a gap.
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadClientPayment } from "@/lib/payments-server";
import { fixedEnds, fixedWeek, longDay, type Package } from "@/lib/payments";
import { getBrand } from "@/lib/brand-server";

export async function FixedTermCard({ supabase, clientId, today, pending }: { supabase: SupabaseClient; clientId: string; today: string; pending: boolean }) {
  const [pay, { COACH_NAME }] = await Promise.all([loadClientPayment(supabase, clientId, today), getBrand()]);
  const pkg = pay.pkg as Package | null;
  if (!pkg || pkg.kind !== "fixed" || !pay.billing) return null;
  // Carried on to a monthly package already: nothing to show.
  if (pay.sub && ["active", "trialing"].includes(pay.sub.status)) return null;

  if (!pay.billing.paid_until) {
    return (
      <Link href="/app/pay" className="card no-play" style={{ textDecoration: "none", color: "var(--fg)", borderColor: "var(--pink)" }}>
        <span className="eyebrow">{pkg.name}</span>
        <h2>Your spot is held</h2>
        <span className="muted small">{pay.billing.pay_by ? `Pay by ${longDay(pay.billing.pay_by)} to keep it.` : "Pay to keep it."}</span>
        <span style={{ color: "var(--pink-hi)", fontWeight: 700 }}>Pay for my spot ›</span>
      </Link>
    );
  }

  if (pending) {
    return (
      <div className="card">
        <span className="eyebrow">{pkg.name}</span>
        <h2>You&apos;re in</h2>
        <p className="muted" style={{ margin: 0 }}>
          Thanks for paying. {COACH_NAME} is checking your health answers before your plan starts, and will message you here.
        </p>
      </div>
    );
  }

  const weeks = pkg.weeks ?? 0;
  const week = fixedWeek(pkg, today);
  const ends = pay.billing.paid_until ?? fixedEnds(pkg);
  const carry = pkg.carry_on_week && (week >= pkg.carry_on_week || (ends && today > ends));
  const pct = weeks ? Math.min(100, Math.round((Math.min(week, weeks) / weeks) * 100)) : 0;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="eyebrow">{pkg.name}</span>
        <span className="muted small">{week === 0 ? `Starts ${longDay(pkg.starts_on)}` : week > weeks ? "Finished" : `Week ${week} of ${weeks}`}</span>
      </div>
      {week > 0 ? (
        <div style={{ height: 8, borderRadius: 8, background: "rgba(255,255,255,.1)" }}>
          <div style={{ width: `${pct}%`, height: 8, borderRadius: 8, background: "var(--pink)" }} />
        </div>
      ) : (
        <span className="muted small">{COACH_NAME} is building your plan. It&apos;ll be here before you start.</span>
      )}
      {carry ? (
        <>
          <h2 className="no-play" style={{ marginTop: 6 }}>Keep it going?</h2>
          <span className="muted small no-play">
            {ends && today <= ends ? `Your ${weeks} weeks finish on ${longDay(ends)}.` : "Your block has finished."} Carry straight on with {COACH_NAME} and there&apos;s no gap in your plan.
          </span>
          <Link href="/app/pay?carry=1#carry" className="no-play" style={{ fontWeight: 700 }}>
            See my options ›
          </Link>
        </>
      ) : null}
    </div>
  );
}
