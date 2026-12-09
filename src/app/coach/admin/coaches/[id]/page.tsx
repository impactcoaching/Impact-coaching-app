import Link from "next/link";
import { notFound } from "next/navigation";
import { addressOf, coachState, loadAdminCoaches, requireAdmin } from "@/lib/admin-server";
import { setCoachPaused } from "@/app/actions/admin";
import { shortDate } from "@/lib/coach-billing";
import { PLATFORM_DOMAIN } from "@/lib/brand";
import { ExtendTrialForm, LimitsForm } from "./AdminForms";

export default async function AdminOneCoach({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const { rows, ready } = await loadAdminCoaches(supabase);
  if (!ready) return <p className="alert">Run 0081_master_admin.sql in Supabase first.</p>;
  const c = rows.find((r) => r.id === id);
  if (!c) notFound();
  const s = coachState(c);
  const address = addressOf(c, PLATFORM_DOMAIN);
  const { data: log } = await supabase
    .from("admin_audit")
    .select("id, at, action")
    .eq("coach_id", c.id)
    .order("at", { ascending: false })
    .limit(5);
  return (
    <>
      <Link href="/coach/admin" className="small muted">
        ‹ All coaches
      </Link>
      <h1>
        {c.brand_name || c.name}
        <span>{c.coach_full_name || ""}</span>
      </h1>
      <div className="card stack" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className={`chip ${s.tone}`}>{s.label}</span>
          <span className="chip">
            {c.clients}
            {c.is_owner ? "" : ` of ${c.client_cap}`} clients
          </span>
          {c.signups ? <span className="chip">{c.signups} sign-ups to review</span> : null}
        </div>
        <span className="small">
          <a href={`https://${address}`} target="_blank" rel="noreferrer">
            {address}
          </a>
          {c.contact_email ? <span className="muted"> · {c.contact_email}</span> : null}
        </span>
        <span className="muted small">Joined {shortDate(c.created_at)}</span>
      </div>
      {!c.is_owner ? (
        <section className="card stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Account</h2>
          {c.billing_status === "trialing" ? <ExtendTrialForm coachId={c.id} /> : null}
          <form action={setCoachPaused} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input type="hidden" name="coach_id" value={c.id} />
            {c.status === "paused" ? (
              <>
                <input type="hidden" name="pause" value="off" />
                <button className="btn primary">Reactivate</button>
                <span className="muted small">Back to whatever their billing says.</span>
              </>
            ) : (
              <>
                <input type="hidden" name="pause" value="on" />
                <button className="btn">Pause (read only)</button>
                <span className="muted small">They and their clients can still look, not save. Stripe billing isn&apos;t changed.</span>
              </>
            )}
          </form>
        </section>
      ) : null}
      <LimitsForm coachId={c.id} cap={c.client_cap} ai={c.ai_enabled} off={c.admin_features ?? {}} note={c.admin_note} isOwner={c.is_owner} />
      {log?.length ? (
        <section className="stack" style={{ gap: 4 }}>
          <h2 style={{ margin: 0 }}>Recent changes</h2>
          {log.map((l) => (
            <span key={l.id} className="small muted">
              {shortDate(l.at)} · {l.action.replace(/_/g, " ")}
            </span>
          ))}
          <Link href={`/coach/admin/audit?coach=${c.id}`} className="small">
            Full log ›
          </Link>
        </section>
      ) : null}
    </>
  );
}
