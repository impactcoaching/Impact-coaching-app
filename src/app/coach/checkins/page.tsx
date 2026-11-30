import Link from "next/link";
import { requireCoach } from "@/lib/auth";

export default async function CoachCheckins({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { supabase } = await requireCoach();
  const sp = await searchParams;
  // Self-guided check-ins are answered by the app's rules, not Adam, so they're left out here.
  let q = supabase
    .from("checkins")
    .select("id, client_id, created_at, weight_kg, coach_seen_at, replied_at, profiles!checkins_client_id_fkey!inner(full_name, status)")
    .neq("profiles.status", "self_guided")
    .order("created_at", { ascending: false })
    .limit(100);
  if (!sp.all) q = q.is("replied_at", null);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; client_id: string; created_at: string; weight_kg: number | null; coach_seen_at: string | null; replied_at: string | null; profiles: { full_name: string | null } | null }[];
  const waiting = rows.filter((r) => !r.replied_at).length;
  const { data: posing } = await supabase
    .from("posing_rounds")
    .select("id, client_id, created_at, profiles!posing_rounds_client_id_fkey(full_name)")
    .is("replied_at", null)
    .order("created_at", { ascending: false })
    .limit(30);
  const rounds = (posing ?? []) as unknown as { id: string; client_id: string; created_at: string; profiles: { full_name: string | null } | null }[];

  return (
    <>
      <span className="eyebrow">Check-ins</span>
      <h1>
        Check-ins<span>{sp.all ? "all recent" : `${waiting || "none"} to reply to`}</span>
      </h1>
      <div className="seg" style={{ alignSelf: "flex-start" }}>
        <Link href="/coach/checkins" className={!sp.all ? "on" : ""}>
          To reply to
        </Link>
        <Link href="/coach/checkins?all=1" className={sp.all ? "on" : ""}>
          All recent
        </Link>
      </div>
      {rounds.length ? (
        <div className="card">
          <span className="eyebrow">Posing rounds to review</span>
          {rounds.map((r) => (
            <Link key={r.id} href={`/coach/clients/${r.client_id}/stage`} className="convo">
              <span>
                <b>{r.profiles?.full_name || "Client"}</b>
                <small className="muted">{new Date(r.created_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</small>
              </span>
              <span className="chip pink">Posing</span>
            </Link>
          ))}
        </div>
      ) : null}
      <div className="card">
        {!rows.length ? <p className="muted" style={{ margin: 0 }}>{sp.all ? "No check-ins yet." : "All caught up. Nice."}</p> : null}
        {rows.map((r) => (
          <Link key={r.id} href={`/coach/clients/${r.client_id}/checkins?c=${r.id}`} className="convo">
            <span>
              <b>{r.profiles?.full_name || "Client"}</b>
              <small className="muted">
                {new Date(r.created_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                {r.weight_kg != null ? ` · ${Number(r.weight_kg)} kg` : ""}
              </small>
            </span>
            {r.replied_at ? <span className="chip">Replied</span> : r.coach_seen_at ? <span className="chip">Seen</span> : <span className="chip pink">New</span>}
          </Link>
        ))}
      </div>
    </>
  );
}
