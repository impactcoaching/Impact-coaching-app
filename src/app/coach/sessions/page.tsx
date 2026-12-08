import Link from "next/link";
import { requireCoach } from "@/lib/auth";

type Row = {
  id: string;
  client_id: string;
  workout_name: string;
  started_at: string;
  finished_at: string | null;
  profiles: { full_name: string | null } | null;
  set_logs: { count: number }[];
};

/** Every workout the coach logged in person with a client (0071_coach_logged.sql), newest first, by month. */
export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireCoach();
  const tz = profile.time_zone || "Europe/London";
  let q = supabase
    .from("workout_logs")
    .select("id, client_id, workout_name, started_at, finished_at, profiles!workout_logs_client_id_fkey(full_name), set_logs(count)")
    .not("logged_by", "is", null)
    .order("started_at", { ascending: false })
    .limit(300);
  const only = sp.client && /^[0-9a-f-]{36}$/i.test(sp.client) ? sp.client : null;
  if (only) q = q.eq("client_id", only);
  const { data, error } = await q;
  const ready = !error;
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.client_id !== profile.id);

  const month = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: tz });
  const groups = new Map<string, Row[]>();
  rows.forEach((r) => groups.set(month(r.started_at), [...(groups.get(month(r.started_at)) ?? []), r]));
  const who = only ? rows[0]?.profiles?.full_name : null;

  return (
    <>
      <span className="eyebrow">Sessions</span>
      <h1>
        With clients
        <span>{rows.length ? `${rows.length} logged` : "none yet"}</span>
      </h1>
      {!ready ? (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>Run SQL 0071_coach_logged.sql to list your sessions here.</p>
        </div>
      ) : !rows.length ? (
        <div className="card">
          <p className="muted small" style={{ margin: 0 }}>
            On a client&apos;s page, tap Log a workout, then Start a session. It saves to their Recent workouts and shows here.
          </p>
        </div>
      ) : null}
      {only ? (
        <Link href="/coach/sessions" className="small">
          ← All clients{who ? ` (showing ${who})` : ""}
        </Link>
      ) : null}
      {[...groups].map(([m, list]) => (
        <div key={m} className="card">
          <h2>
            {m} <span className="muted small">{list.length} {list.length === 1 ? "session" : "sessions"}</span>
          </h2>
          <ul className="clist">
            {list.map((r) => {
              const mins = r.finished_at ? Math.max(1, Math.round((+new Date(r.finished_at) - +new Date(r.started_at)) / 60000)) : null;
              const sets = r.set_logs?.[0]?.count ?? 0;
              return (
                <li key={r.id}>
                  <Link href={`/coach/clients/${r.client_id}/training?log=${r.id}#log-${r.id}`} className="rlog">
                    <span>
                      <b>{r.profiles?.full_name || "Client"}</b> · {r.workout_name}
                      <span className="muted small">
                        {" "}
                        · {new Date(r.started_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz })}
                        {mins ? ` · ${mins} min` : ""}
                        {sets ? ` · ${sets} sets` : ""}
                      </span>
                    </span>
                    <span className="link small">Open ›</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}
