import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { fmtShort } from "@/lib/stage";

const STATUS: Record<string, string> = { signing_up: "Filling in sign-up", pending: "To review", trial: "Free trial", self_guided: "Self-guided", active: "Active", paused: "Paused", ended: "Ended" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const { supabase } = await requireCoach();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, status, country, created_at, client_intake(goal, competes, division, screening_flag)")
    .eq("role", "client")
    .order("full_name");
  const all = data ?? [];
  const { data: trips } = await supabase.from("holidays").select("client_id, starts_on, ends_on").gte("ends_on", new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  const awayFor: Record<string, string> = {};
  (trips ?? []).forEach((t) => {
    if (t.starts_on <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) awayFor[t.client_id] = `Away until ${fmtShort(t.ends_on)}`;
  });
  // Self-guided clients have their own list (Coach > Self-guided).
  const rows = all.filter((c) => c.status !== "ended" && c.status !== "self_guided");
  const ended = all.filter((c) => c.status === "ended");
  return (
    <>
      <span className="eyebrow">Clients</span>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <h1>
          Clients<span>{rows.length} current</span>
        </h1>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Link href="/coach/clients/bulk" className="btn">
            Add several
          </Link>
          <Link href="/coach/clients/new" className="btn primary">
            Add client
          </Link>
        </div>
      </div>
      {deleted ? (
        <div className="alert ok" role="status">
          Client deleted. Their account, data, photos and videos have all been removed.
        </div>
      ) : null}
      <div className="card">
        {rows.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {ended.length ? "No current clients." : "No clients yet."}
          </p>
        ) : (
          <ClientTable rows={rows} away={awayFor} />
        )}
      </div>
      {ended.length ? (
        <details className="card ended-list">
          <summary>Ended ({ended.length})</summary>
          <ClientTable rows={ended} />
        </details>
      ) : null}
    </>
  );
}

type Row = {
  id: string;
  full_name: string | null;
  status: string;
  country: string | null;
  client_intake: { goal: string; competes: boolean; division: string | null; screening_flag: boolean } | { goal: string; competes: boolean; division: string | null; screening_flag: boolean }[] | null;
};

function ClientTable({ rows, away }: { rows: Row[]; away?: Record<string, string> }) {
  return (
    <div className="tbl-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Goal</th>
            <th>Country</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const intake = Array.isArray(c.client_intake) ? c.client_intake[0] : c.client_intake;
            return (
              <tr key={c.id}>
                <td>
                  <Link href={`/coach/clients/${c.id}`}>{c.full_name || "No name yet"}</Link>
                </td>
                <td className="muted">{intake ? (intake.competes && intake.division ? intake.division : intake.goal.replace("_", " ")) : "–"}</td>
                <td className="muted">{c.country ?? "–"}</td>
                <td>
                  <span className={`chip${c.status === "pending" ? " pink" : ""}`}>{STATUS[c.status]}</span>
                  {intake?.screening_flag ? <span className="chip warn" style={{ marginLeft: 6 }}>Health flag</span> : null}
                  {away?.[c.id] ? <span className="chip pink" style={{ marginLeft: 6 }}>{away[c.id]}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
