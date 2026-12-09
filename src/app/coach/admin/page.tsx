import Link from "next/link";
import { addressOf, coachState, loadAdminCoaches, requireAdmin } from "@/lib/admin-server";
import { COACH_PLAN, monthlyValue, shortDate } from "@/lib/coach-billing";
import { PLATFORM_DOMAIN } from "@/lib/brand";
import { WorkoutXTest } from "./WorkoutXTest";

export default async function AdminCoaches() {
  const { supabase } = await requireAdmin();
  const { rows, ready } = await loadAdminCoaches(supabase);
  if (!ready) return <p className="alert">Run 0081_master_admin.sql in Supabase to see your coaches here.</p>;
  const others = rows.filter((c) => !c.is_owner);
  const payingRows = others.filter((c) => c.billing_status === "active" && c.status !== "paused");
  const paying = payingRows.length;
  const mrr = Math.round(payingRows.reduce((n, c) => n + monthlyValue(c.billing_interval), 0));
  const yearlyCount = payingRows.filter((c) => c.billing_interval === "year").length;
  const trial = others.filter((c) => c.billing_status === "trialing" && c.status !== "paused").length;
  const failed = others.filter((c) => c.billing_status === "past_due" || c.billing_status === "unpaid").length;
  const clients = others.reduce((n, c) => n + c.clients, 0);
  return (
    <>
      <h1>
        Coaches<span>{others.length} signed up</span>
      </h1>
      <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
        <div className="card stack" style={{ gap: 4 }}>
          <span className="eyebrow">Monthly income</span>
          <b style={{ fontSize: 24 }}>NZ${mrr.toLocaleString("en-NZ")}</b>
          <span className="muted small">
            {paying} paying{yearlyCount ? `, ${yearlyCount} yearly` : ""}
          </span>
        </div>
        <div className="card stack" style={{ gap: 4 }}>
          <span className="eyebrow">Free month</span>
          <b style={{ fontSize: 24 }}>{trial}</b>
          <span className="muted small">NZ${(trial * COACH_PLAN.monthlyNzd).toLocaleString("en-NZ")} if they stay</span>
        </div>
        <div className="card stack" style={{ gap: 4 }}>
          <span className="eyebrow">Failed payments</span>
          <b style={{ fontSize: 24, color: failed ? "var(--warn)" : undefined }}>{failed}</b>
          <span className="muted small">read only after {COACH_PLAN.graceDays} days</span>
        </div>
        <div className="card stack" style={{ gap: 4 }}>
          <span className="eyebrow">Their clients</span>
          <b style={{ fontSize: 24 }}>{clients}</b>
          <span className="muted small">across all coaches</span>
        </div>
      </div>
      {rows.length ? (
        <div className="tbl-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Plan</th>
                <th>Clients</th>
                <th>Sign-ups</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const s = coachState(c);
                return (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/coach/admin/coaches/${c.id}`}>
                        <b>{c.brand_name || c.name}</b>
                      </Link>
                      <br />
                      <span className="muted small">
                        {c.coach_full_name ? `${c.coach_full_name} · ` : ""}
                        {addressOf(c, PLATFORM_DOMAIN)}
                      </span>
                    </td>
                    <td>
                      <span className={`chip ${s.tone}`}>{s.label}</span>
                      {!c.ai_enabled ? <span className="muted small"> AI off</span> : null}
                    </td>
                    <td>
                      {c.clients}
                      {c.is_owner ? "" : <span className="muted small"> / {c.client_cap}</span>}
                    </td>
                    <td>{c.signups || <span className="muted">0</span>}</td>
                    <td className="small">{shortDate(c.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="muted small" style={{ margin: 0 }}>
        You see counts and settings only. Coaches&apos; clients, plans and messages stay private to them.
      </p>
      <WorkoutXTest />
    </>
  );
}
