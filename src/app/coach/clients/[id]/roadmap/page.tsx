import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { SaveButton } from "@/components/SaveButton";
import { todayIn } from "@/lib/nutrition";
import { MODULES } from "@/lib/checkins";
import { applyRoadmap, loadRoadmap } from "@/lib/roadmap-server";
import { PHASE_KINDS, daysBetween, fmtDay, spanText, targetText, weeksText, type PhaseSpan } from "@/lib/roadmap";
import { addMilestone, addPhase, deleteMilestone, deletePhase, quickStart, saveMilestone, savePhase, setRoadmapOn, toggleMilestone } from "@/app/actions/roadmap";

const STYLE: Record<string, string> = { macros: "Macros", plan: "Meal plan", portions: "Portions" };

export default async function RoadmapPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rm?: string; open?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name, time_zone").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "They";
  const today = todayIn(c.time_zone);
  // A phase that has started puts its plans live first, so the lists below show the right ones.
  await applyRoadmap(id, c.time_zone);
  const [rm, { data: progs }, { data: plans }] = await Promise.all([
    loadRoadmap(supabase, id, today),
    supabase.from("programmes").select("id, name, is_live, client_made").eq("client_id", id).order("created_at", { ascending: false }),
    supabase.from("nutrition_plans").select("id, style, template_name, is_live, created_at").eq("client_id", id).order("created_at", { ascending: false }),
  ]);
  const planIds = (plans ?? []).map((p) => p.id as string);
  const { data: dts } = planIds.length ? await supabase.from("day_types").select("plan_id, kcal, position, client_made").in("plan_id", planIds).order("position") : { data: [] };
  const kcalOf = new Map<string, number>();
  for (const d of dts ?? []) if (!d.client_made && d.kcal && !kcalOf.has(d.plan_id as string)) kcalOf.set(d.plan_id as string, d.kcal as number);

  const progList = (progs ?? []).filter((p) => !p.client_made).map((p) => ({ id: p.id as string, label: `${p.name}${p.is_live ? " (live now)" : ""}` }));
  const planList = (plans ?? []).map((p) => {
    const kcal = kcalOf.get(p.id as string);
    const bits = [p.template_name || STYLE[p.style as string] || "Plan", kcal ? `${kcal.toLocaleString("en-GB")} kcal` : null, `made ${fmtDay(String(p.created_at).slice(0, 10))}`];
    return { id: p.id as string, label: `${bits.filter(Boolean).join(" · ")}${p.is_live ? " (live now)" : ""}` };
  });
  const progName = new Map((progs ?? []).map((p) => [p.id as string, p.name as string]));
  const planName = new Map(planList.map((p) => [p.id, p.label.replace(" (live now)", "")]));

  const spans = rm.spans;
  const doneCount = rm.milestones.filter((m) => m.done_at).length;
  const hidden = <input type="hidden" name="client_id" value={id} />;

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="roadmap" self={self} />

      {!rm.ready ? (
        <p className="alert small" style={{ margin: 0 }}>
          Roadmaps need a quick database update first: run 0066_roadmaps.sql in Supabase.
        </p>
      ) : null}
      {sp.rm === "sql" ? <p className="alert error small" style={{ margin: 0 }}>That didn&apos;t save. Has 0066_roadmaps.sql been run?</p> : null}
      {sp.rm === "clash" ? <p className="alert error small" style={{ margin: 0 }}>Another phase already starts that day. Pick a different date.</p> : null}
      {sp.rm === "len" ? <p className="alert error small" style={{ margin: 0 }}>Setting the length of the last phase needs a quick database update: run 0091_roadmap_phase_weeks.sql in Supabase.</p> : null}
      {sp.rm === "check" ? <p className="alert error small" style={{ margin: 0 }}>Something didn&apos;t look right. Check the name, dates and target weight.</p> : null}

      <section className="card">
        <form action={setRoadmapOn} className="row" style={{ justifyContent: "space-between" }}>
          {hidden}
          <div className="stack" style={{ gap: 2 }}>
            <h2 style={{ margin: 0 }}>Roadmap</h2>
            <span className="small muted">{rm.on ? `${first} sees it on Home` : `Hidden from ${first}`}</span>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className={`chip${!rm.on ? " pink" : ""}`} name="on" value="false" disabled={!rm.on}>
              Off
            </button>
            <button className={`chip${rm.on ? " pink" : ""}`} name="on" value="true" disabled={rm.on}>
              On
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Phases</h2>
          {spans.length ? <span className="small muted">{spans.length === 1 ? "1 phase" : `${spans.length} phases`}</span> : null}
        </div>

        {!spans.length ? (
          <div className="stack" style={{ gap: 8 }}>
            <span className="small muted">Start from a shape, then change anything:</span>
            <form action={quickStart} className="row" style={{ gap: 8 }}>
              {hidden}
              <button className="btn small" name="shape" value="competitor">
                Competitor
              </button>
              <button className="btn small" name="shape" value="lifestyle">
                Lifestyle
              </button>
            </form>
          </div>
        ) : (
          <div className="rm-edit">
            {spans.map((p) => (
              <PhaseRow key={p.id} p={p} last={p.id === spans[spans.length - 1].id} clientId={id} today={today} first={first} open={sp.open === p.id || (!sp.open && p.state === "now")} progs={progList} plans={planList} progName={progName} planName={planName} />
            ))}
          </div>
        )}

        <form action={addPhase} className="stack" style={{ gap: 6 }}>
          {hidden}
          <span className="small muted">Add a phase</span>
          <label className="field rm-add-date">
            Starts <span className="hint">leave blank to follow on from the last one</span>
            <input className="ctl" type="date" name="starts_on" />
          </label>
          <div className="rm-add">
            {PHASE_KINDS.map((k) => (
              <button key={k.value} className="chip" name="kind" value={k.value}>
                + {k.label}
              </button>
            ))}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Milestones</h2>
          {rm.milestones.length ? (
            <span className="small muted">
              {doneCount} of {rm.milestones.length} done
            </span>
          ) : null}
        </div>
        {rm.milestones.length ? (
          <div className="rm-mlist">
            {rm.milestones.map((m) => {
              const sub = [m.done_at ? `Done ${fmtDay(m.done_at.slice(0, 10))}` : m.due_on ? fmtDay(m.due_on) : null, !m.done_at ? targetText(m, rm.latestKg) : m.target_kg != null ? `Target ${m.target_kg} kg` : null].filter(Boolean).join(" · ");
              return (
                <div key={m.id} className="rm-mrow">
                  <form action={toggleMilestone}>
                    {hidden}
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="done" value={m.done_at ? "true" : "false"} />
                    <button className={`rm-tick${m.done_at ? " done" : ""}`} aria-label={m.done_at ? "Mark not done" : "Mark done"} />
                  </form>
                  <div className="stack" style={{ gap: 0, minWidth: 0 }}>
                    <b style={m.done_at ? { textDecoration: "line-through", color: "var(--muted)" } : undefined}>{m.title}</b>
                    {sub ? <span className="small muted">{sub}</span> : null}
                  </div>
                  <details className="rm-medit">
                    <summary className="link small">Edit</summary>
                    <form action={saveMilestone} className="stack" style={{ gap: 8 }}>
                      {hidden}
                      <input type="hidden" name="id" value={m.id} />
                      <input className="ctl" name="title" defaultValue={m.title} maxLength={120} required aria-label="Milestone" />
                      <div className="rm-grid">
                        <label className="field">
                          Date <span className="hint">optional</span>
                          <input className="ctl" type="date" name="due_on" defaultValue={m.due_on ?? ""} />
                        </label>
                        <label className="field">
                          Target kg <span className="hint">optional</span>
                          <input className="ctl" name="target_kg" inputMode="decimal" defaultValue={m.target_kg ?? ""} />
                        </label>
                      </div>
                      <div className="row" style={{ justifyContent: "space-between" }}>
                        <SaveButton label="Save" />
                        <button formAction={deleteMilestone} className="link small" style={{ color: "var(--muted)" }}>
                          Remove
                        </button>
                      </div>
                    </form>
                  </details>
                </div>
              );
            })}
          </div>
        ) : null}
        <form action={addMilestone} className="rm-msadd">
          {hidden}
          <input className="ctl" name="title" placeholder="e.g. First 5 kg, show day, holiday" maxLength={120} required aria-label="New milestone" />
          <input className="ctl" type="date" name="due_on" aria-label="Date (optional)" />
          <input className="ctl" name="target_kg" inputMode="decimal" placeholder="Target kg" aria-label="Target kg (optional)" />
          <button className="btn primary small">Add</button>
        </form>
      </section>
    </>
  );
}

function PhaseRow({
  p,
  last,
  clientId,
  today,
  first,
  open,
  progs,
  plans,
  progName,
  planName,
}: {
  p: PhaseSpan;
  last: boolean;
  clientId: string;
  today: string;
  first: string;
  open: boolean;
  progs: { id: string; label: string }[];
  plans: { id: string; label: string }[];
  progName: Map<string, string>;
  planName: Map<string, string>;
}) {
  const inDays = daysBetween(today, p.starts_on);
  const when = p.state === "now" ? `Now · wk ${p.week}` : p.state === "past" ? "Done" : inDays < 14 ? `in ${inDays} day${inDays === 1 ? "" : "s"}` : `in ${weeksText(Math.round(inDays / 7))}`;
  const linked = [p.programme_id ? progName.get(p.programme_id) : null, p.nutrition_plan_id ? planName.get(p.nutrition_plan_id) : null, p.checkin_module ? MODULES[p.checkin_module as keyof typeof MODULES]?.label : null].filter(Boolean) as string[];
  const switches = p.auto_switch && linked.length > 0;
  return (
    <details className={`rm-row${p.state === "now" ? " now" : ""}${p.state === "past" ? " past" : ""}`} open={open} id={`p-${p.id}`}>
      <summary>
        <b>{p.name}</b>
        <span className={`chip${p.state === "now" ? " pink" : ""}`}>{when}</span>
        <span className="small muted">
          {spanText(p)}
          {p.kind === "peak" ? (
            <>
              {" · "}
              <Link href={`/coach/clients/${clientId}/peak`}>Peak week tab</Link>
            </>
          ) : null}
        </span>
        {linked.length || p.state === "next" ? (
          <span className="rm-links">
            {linked.map((l) => (
              <span key={l} className="chip">
                {l}
              </span>
            ))}
            {p.state === "next" && switches ? <span className="chip pink">Switches over {fmtDay(p.starts_on)}</span> : null}
            {p.state === "next" && !linked.length ? <span className="chip warn">No plans linked</span> : null}
          </span>
        ) : null}
      </summary>
      <form action={savePhase}>
        <input type="hidden" name="client_id" value={clientId} />
        <input type="hidden" name="id" value={p.id} />
        <div className="rm-grid">
          <label className="field">
            Name
            <input className="ctl" name="name" defaultValue={p.name} maxLength={60} required />
          </label>
          <label className="field">
            Starts
            <input className="ctl" type="date" name="starts_on" defaultValue={p.starts_on} required />
          </label>
          <label className="field">
            Weeks {last ? <span className="hint">blank = no end yet</span> : <span className="hint">moves the phases after it</span>}
            <input type="hidden" name="weeks_was" value={p.weeks ?? ""} />
            <input className="ctl" type="number" name="weeks" min={1} max={104} step={1} inputMode="numeric" defaultValue={p.weeks ?? ""} required={!last} />
          </label>
          <label className="field">
            Training
            <select className="ctl" name="programme_id" defaultValue={p.programme_id ?? ""}>
              <option value="">Leave as it is</option>
              {progs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Nutrition
            <select className="ctl" name="nutrition_plan_id" defaultValue={p.nutrition_plan_id ?? ""}>
              <option value="">Leave as it is</option>
              {plans.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Check-in
            <select className="ctl" name="checkin_module" defaultValue={p.checkin_module ?? ""}>
              <option value="">Leave as it is</option>
              {Object.entries(MODULES).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field rm-check">
            <span className="row" style={{ gap: 8, flexWrap: "nowrap", fontWeight: 400 }}>
              <input type="checkbox" name="auto_switch" defaultChecked={p.auto_switch} />
              Put these live when it starts
            </span>
          </label>
        </div>
        <label className="field">
          Note for {first} <span className="hint">optional</span>
          <textarea className="ctl" name="note" rows={2} maxLength={1000} defaultValue={p.note ?? ""} />
        </label>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <SaveButton label="Save" />
          <button formAction={deletePhase} className="link small" style={{ color: "var(--muted)" }}>
            Remove
          </button>
        </div>
      </form>
    </details>
  );
}
