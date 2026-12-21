import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { SaveButton } from "@/components/SaveButton";
import { savePtPrices } from "@/app/actions/onboard";
import { loadPtPrices } from "@/lib/in-person-server";
import { clock, readPlan } from "@/lib/in-person";
import { CURRENCIES, money } from "@/lib/payments";
import { addDays, isoWeekday, todayIn } from "@/lib/nutrition";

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
export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ client?: string; prices?: string }> }) {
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

  // Coming up (0095): the next 7 days of in-person sessions from each client's set times or booked session.
  const today = todayIn(tz);
  const [prices, { data: plans, error: plansErr }] = await Promise.all([
    loadPtPrices(supabase),
    supabase.from("client_settings").select("client_id, sessions, profiles!inner(full_name, status)").in("coaching", ["in_person", "both"]),
  ]);
  type Up = { date: string; time: string; name: string; id: string; minutes: number };
  const coming: Up[] = [];
  for (const row of (plans ?? []) as unknown as { client_id: string; sessions: unknown; profiles: { full_name: string | null; status: string } }[]) {
    if (row.profiles.status === "ended") continue;
    const plan = readPlan(row.sessions);
    if (!plan) continue;
    const add = (date: string, time: string) => coming.push({ date, time, name: row.profiles.full_name || "Client", id: row.client_id, minutes: plan.minutes });
    if (plan.mode === "book") {
      if (plan.next_on && plan.next_on >= today && plan.next_on <= addDays(today, 6)) add(plan.next_on, plan.next_time ?? plan.time);
    } else for (let i = 0; i < 7; i++) if (plan.days.includes(isoWeekday(addDays(today, i)))) add(addDays(today, i), plan.time);
  }
  coming.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const dayName = (d: string) => (d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }));

  return (
    <>
      <span className="eyebrow">Sessions</span>
      <h1>
        With clients
        <span>{rows.length ? `${rows.length} logged` : "none yet"}</span>
      </h1>
      {!plansErr && coming.length ? (
        <div className="card">
          <h2>Coming up</h2>
          <ul className="clist">
            {coming.map((u) => (
              <li key={`${u.id}${u.date}${u.time}`}>
                <Link href={`/coach/clients/${u.id}`} className="rlog">
                  <span>
                    <b>{dayName(u.date)}</b> · {clock(u.time)} · {u.name}
                    <span className="muted small"> · {u.minutes} min</span>
                  </span>
                  <span className="link small">Open ›</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!plansErr ? (
        <details className="card" id="prices" open={!prices || !!sp.prices}>
          <summary>
            <b>Your session prices</b>
            <span className="muted small no-play"> · {prices ? `${money(prices.single, prices.currency)} a session, ${prices.pack_size} for ${money(prices.pack, prices.currency)}` : "not set yet"}</span>
          </summary>
          <form action={savePtPrices} className="stack" style={{ marginTop: 10 }}>
            <input type="hidden" name="back" value="/coach/sessions#prices" />
            {sp.prices === "bad" ? <p className="alert error small" style={{ margin: 0 }}>Check the prices: a session, a pack and how many are in it.</p> : null}
            <div className="grid2">
              <label className="field">
                One session
                <input className="ctl num no-play" name="pt_single" inputMode="decimal" defaultValue={prices ? String(prices.single / 100) : ""} required />
              </label>
              <label className="field">
                Pack price
                <input className="ctl num no-play" name="pt_pack" inputMode="decimal" defaultValue={prices ? String(prices.pack / 100) : ""} required />
              </label>
              <label className="field">
                Sessions in a pack
                <input className="ctl num" name="pt_pack_size" type="number" min={2} max={50} defaultValue={prices?.pack_size ?? 4} required />
              </label>
              <label className="field">
                Session length (minutes)
                <input className="ctl num" name="sess_minutes" type="number" min={15} max={180} defaultValue={prices?.minutes ?? 45} />
              </label>
              <label className="field">
                Currency
                <select className="ctl" name="pt_currency" defaultValue={prices?.currency ?? "nzd"}>
                  {CURRENCIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <SaveButton label="Save prices" />
          </form>
        </details>
      ) : null}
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
