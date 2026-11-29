import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { saveSupplements } from "@/app/actions/supplements";
import { addDays, todayIn } from "@/lib/nutrition";
import { dosesPerDay, readSupplements, supLogId } from "@/lib/supplements";
import { SupplementsEditor } from "./SupplementsEditor";

export default async function SupplementsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name, time_zone").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";
  const today = todayIn(c.time_zone);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const [{ data: settings }, { data: logs }] = await Promise.all([
    supabase.from("client_settings").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("habit_logs").select("habit_id, log_date, value").eq("client_id", id).like("habit_id", "sup:%").gte("log_date", days[0]).lte("log_date", today),
  ]);
  const list = readSupplements(settings);
  const ticked = list.filter((s) => dosesPerDay(s) > 0);
  const val = new Map((logs ?? []).map((l) => [`${l.habit_id}:${l.log_date}`, Number(l.value)]));

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="supplements" self={self} />
      {sp.saved ? <p className="alert ok small" style={{ margin: 0 }}>Saved. {first} sees these on their Food page and can tick them off on Home.</p> : null}
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>Couldn&apos;t save. If this keeps happening, SQL 0033 may not have been run yet.</p> : null}
      <form action={saveSupplements} className="stack">
        <input type="hidden" name="client_id" value={c.id} />
        <section className="card">
          <h2>Supplements</h2>
          <SupplementsEditor initial={list} first={first} />
        </section>
        <button className="btn primary" style={{ alignSelf: "flex-start" }}>
          Save supplements
        </button>
      </form>

      {ticked.length ? (
        <section className="card">
          <h2>Last 7 days</h2>
          <div style={{ overflowX: "auto" }}>
            <table className="habit-grid">
              <thead>
                <tr>
                  <th />
                  {days.map((d) => (
                    <th key={d}>{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ticked.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.name}</th>
                    {days.map((d) => {
                      const v = val.get(`${supLogId(s)}:${d}`) ?? 0;
                      const need = dosesPerDay(s);
                      return (
                        <td key={d} className={v >= need ? "ok" : v > 0 ? "miss" : ""}>
                          {v <= 0 ? "·" : need > 1 ? `${v}/${need}` : "✓"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
