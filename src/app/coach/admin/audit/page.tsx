import Link from "next/link";
import { loadAdminCoaches, requireAdmin } from "@/lib/admin-server";

type Row = { id: number; at: string; coach_id: string | null; action: string; detail: Record<string, unknown> };

const LABEL: Record<string, string> = {
  limits: "Changed limits",
  pause: "Paused",
  reactivate: "Reactivated",
  extend_trial: "Extended free month",
  announcement: "Posted announcement",
  announcement_end: "Took down announcement",
  welcome_video: "Changed welcome video",
};

function summary(r: Row) {
  const d = r.detail ?? {};
  if (r.action === "extend_trial") return `${d.days} days`;
  if (r.action === "announcement") return String(d.body ?? "").slice(0, 80);
  if (r.action === "limits") {
    const a = (d.after ?? {}) as { client_cap?: number; ai_enabled?: boolean; admin_features?: Record<string, boolean> };
    const off = Object.keys(a.admin_features ?? {}).length;
    return `cap ${a.client_cap}, AI ${a.ai_enabled ? "on" : "off"}${off ? `, ${off} features off` : ""}`;
  }
  return "";
}

export default async function AdminAudit({ searchParams }: { searchParams: Promise<{ coach?: string }> }) {
  const { supabase } = await requireAdmin();
  const { coach } = await searchParams;
  let q = supabase.from("admin_audit").select("id, at, coach_id, action, detail").order("at", { ascending: false }).limit(200);
  if (coach && /^[0-9a-f-]{36}$/i.test(coach)) q = q.eq("coach_id", coach);
  const [{ data, error }, { rows }] = await Promise.all([q.returns<Row[]>(), loadAdminCoaches(supabase)]);
  const names = new Map(rows.map((c) => [c.id, c.brand_name || c.name]));
  return (
    <>
      <h1>
        Audit log<span>every admin change</span>
      </h1>
      {error ? <p className="alert">Run 0081_master_admin.sql in Supabase to keep a log.</p> : null}
      {coach ? (
        <Link href="/coach/admin/audit" className="small">
          Show every coach
        </Link>
      ) : null}
      {data?.length ? (
        <div className="tbl-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Coach</th>
                <th>What</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td className="small">{new Date(r.at).toLocaleString("en-NZ", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>{r.coach_id ? <Link href={`/coach/admin/coaches/${r.coach_id}`}>{names.get(r.coach_id) ?? "Coach"}</Link> : <span className="muted">Everyone</span>}</td>
                  <td>
                    {LABEL[r.action] ?? r.action}
                    <span className="muted small"> {summary(r)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !error ? (
        <p className="muted small">Nothing yet.</p>
      ) : null}
    </>
  );
}
