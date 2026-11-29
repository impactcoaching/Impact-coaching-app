import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { saveHabits } from "@/app/actions/habits";
import { addDays, todayIn } from "@/lib/nutrition";
import { WEIGH_INS, habitOnTrack, readHabits } from "@/lib/home";
import { HabitsEditor } from "./HabitsEditor";

const IDEAS = ["7 to 8 hours of sleep", "Protein at every meal", "Coffee: no more than 2 cups", "Hit your step target", "Ten minutes outside before 10am", "Phone away an hour before bed"];

export default async function HabitsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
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
    supabase.from("habit_logs").select("habit_id, log_date, value").eq("client_id", id).gte("log_date", days[0]).lte("log_date", today),
  ]);
  const habits = readHabits(settings);
  const water = (settings?.water_target_ml as number | null | undefined) ?? null;
  const weigh = ((settings?.weigh_ins as string | undefined) ?? "daily") as keyof typeof WEIGH_INS;
  const val = new Map((logs ?? []).map((l) => [`${l.habit_id}:${l.log_date}`, Number(l.value)]));
  const errText =
    sp.error === "water"
      ? "The water target should be between 0.25 and 10 litres."
      : sp.error
        ? "Couldn't save. If this keeps happening, SQL 0031 may not have been run yet."
        : null;

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="habits" self={self} />
      {sp.saved ? <p className="alert ok small" style={{ margin: 0 }}>Saved. {first} sees the pinned habits and water on their Home page.</p> : null}
      {errText ? <p className="alert error small" style={{ margin: 0 }}>{errText}</p> : null}
      <form action={saveHabits} className="stack">
        <input type="hidden" name="client_id" value={c.id} />
        <section className="card">
          <div>
            <h2>Daily habits</h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              Tick-off habits, or counted ones with a number and a unit (at least 5 portions, no more than 2 shots). Pinned ones show on {first}&apos;s Home page; the rest are one tap away. All of them go in the plan PDF. Up to 12.
            </p>
          </div>
          <HabitsEditor initial={habits} first={first} />
          <p className="muted small" style={{ margin: 0 }}>
            Ideas: {IDEAS.join(" · ")}
          </p>
        </section>

        <section className="card">
          <h2>Water and weigh-ins</h2>
          <label className="field">
            Daily water target <span className="hint">Litres. Leave blank for none. If their nutrition plan has water for that day, the plan wins.</span>
            <input className="ctl num" name="water_l" inputMode="decimal" defaultValue={water ? String(water / 1000) : ""} placeholder="e.g. 2.5" style={{ maxWidth: 160 }} />
          </label>
          <label className="field">
            Weigh-ins <span className="hint">Daily shows the weigh-in on Home with the 7 day average. Pick weekly or off for anyone who finds daily numbers stressful.</span>
            <select className="ctl" name="weigh_ins" defaultValue={weigh} style={{ maxWidth: 320 }}>
              {Object.entries(WEIGH_INS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </section>

        <button className="btn primary" style={{ alignSelf: "flex-start" }}>
          Save habits and water
        </button>
      </form>

      {habits.length ? (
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
                {habits.map((h) => (
                  <tr key={h.id}>
                    <th scope="row">{h.text}</th>
                    {days.map((d) => {
                      const v = val.get(`${h.id}:${d}`);
                      const ok = v != null && habitOnTrack(h, v);
                      return (
                        <td key={d} className={v == null || (h.kind === "tick" && v === 0) ? "" : ok ? "ok" : "miss"} title={v == null ? "Nothing logged" : String(v)}>
                          {v == null ? "·" : h.kind === "tick" ? (v > 0 ? "✓" : "·") : v}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Pink means done or within the limit. Amber means over a limit or short of a target.
          </p>
        </section>
      ) : null}
    </>
  );
}
