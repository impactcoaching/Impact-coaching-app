import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadFeatures } from "@/lib/features-server";
import { ClientsTabs } from "@/components/leads/ClientsTabs";
import { fmtShort } from "@/lib/stage";
import { COACHING_TYPES, coachingLabel, type CoachingType } from "@/lib/in-person";

const STATUS: Record<string, string> = { signing_up: "Filling in sign-up", pending: "To review", trial: "Free trial", self_guided: "Self-guided", active: "Active", paused: "Paused", ended: "Ended" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ deleted?: string; type?: string }> }) {
  const { deleted, type: typeParam } = await searchParams;
  const { supabase } = await requireCoach();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, status, country, created_at, client_intake(goal, competes, division, screening_flag)")
    .eq("role", "client")
    .order("full_name");
  const all = data ?? [];
  const f = await loadFeatures(supabase);
  // In person, online or both (0095). Before that SQL there's no column: everyone is online and there's no filter.
  const { data: kinds, error: kindsErr } = await supabase.from("client_settings").select("client_id, coaching");
  const typeOf: Record<string, CoachingType> = {};
  (kinds ?? []).forEach((k) => (typeOf[k.client_id as string] = (k.coaching as CoachingType) ?? "online"));
  const kindOf = (id: string) => typeOf[id] ?? "online";
  const { data: trips } = await supabase.from("holidays").select("client_id, starts_on, ends_on").gte("ends_on", new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  const awayFor: Record<string, string> = {};
  (trips ?? []).forEach((t) => {
    if (t.starts_on <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) awayFor[t.client_id] = `Away until ${fmtShort(t.ends_on)}`;
  });
  // Self-guided clients have their own list (Coach > Self-guided).
  const current = all.filter((c) => c.status !== "ended" && c.status !== "self_guided");
  const filter = COACHING_TYPES.find((t) => t.value === typeParam)?.value ?? null;
  const rows = filter ? current.filter((c) => kindOf(c.id) === filter) : current;
  const counts = Object.fromEntries(COACHING_TYPES.map((t) => [t.value, current.filter((c) => kindOf(c.id) === t.value).length]));
  const mixed = !kindsErr && COACHING_TYPES.filter((t) => counts[t.value] > 0).length > 1;
  const ended = all.filter((c) => c.status === "ended");
  return (
    <>
      {f.leads ? <ClientsTabs active="clients" /> : <span className="eyebrow">Clients</span>}
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <h1>
          Clients<span>{current.length} current</span>
        </h1>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Link href="/coach/clients/bulk" className="btn">
            Add several
          </Link>
          <Link href="/coach/clients/new" className="btn">
            Quick add
          </Link>
          {kindsErr ? null : (
            <Link href="/coach/clients/onboard" className="btn primary">
              Onboard a client
            </Link>
          )}
        </div>
      </div>
      {deleted ? (
        <div className="alert ok" role="status">
          Client deleted. Their account, data, photos and videos have all been removed.
        </div>
      ) : null}
      {mixed || filter ? (
        <nav className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Filter clients">
          <Link href="/coach/clients" className={`btn small${filter ? "" : " primary"}`} aria-current={filter ? undefined : "page"}>
            All {current.length}
          </Link>
          {COACHING_TYPES.map((t) => (
            <Link key={t.value} href={`/coach/clients?type=${t.value}`} className={`btn small${filter === t.value ? " primary" : ""}`} aria-current={filter === t.value ? "page" : undefined}>
              {t.label} {counts[t.value]}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="card">
        {rows.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {filter ? `No ${coachingLabel(filter).toLowerCase()} clients.` : ended.length ? "No current clients." : "No clients yet."}
          </p>
        ) : (
          <ClientTable rows={rows} away={awayFor} kind={kindsErr ? undefined : typeOf} />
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

function ClientTable({ rows, away, kind }: { rows: Row[]; away?: Record<string, string>; kind?: Record<string, CoachingType> }) {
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
                  {kind && kind[c.id] && kind[c.id] !== "online" ? (
                    <span className={`chip${kind[c.id] === "both" ? " pink" : ""}`} style={{ marginLeft: 6 }}>
                      {coachingLabel(kind[c.id])}
                    </span>
                  ) : null}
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
