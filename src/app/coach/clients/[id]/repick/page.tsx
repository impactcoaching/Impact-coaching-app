import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { repickPlan } from "@/app/actions/templates";
import { GOALS, programmeClass } from "@/lib/options";
import { dayList } from "@/lib/training-days";
import { rankNutrition, rankProgrammes, targetKcal, nutritionStyle, wantDays, type Pick, type RepickIntake, type Tpl } from "@/lib/repick";
import { templatePath } from "@/lib/templates";
import { getBrand } from "@/lib/brand-server";

export default async function RepickPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireCoach();
  const { data: c } = await supabase.from("profiles").select("id, full_name").eq("id", id).eq("role", "client").maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";

  const [{ data: intakeRow }, { data: gym }, { data: prog }, { data: plan }, { data: tpls, error: tErr }] = await Promise.all([
    supabase.from("client_intake").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("gyms").select("equipment").eq("client_id", id).order("is_main", { ascending: false }).order("created_at").limit(1).maybeSingle(),
    supabase.from("programmes").select("name, template_name").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("nutrition_plans").select("style, template_name").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("templates").select("id, kind, name, summary, audience, competitor").order("name"),
  ]);
  const intake = intakeRow as (RepickIntake & { focus_areas?: string[] | null }) | null;
  const list = (tpls ?? []) as (Tpl & { kind: string })[];
  const kit = (gym?.equipment as string[] | null) ?? [];
  const progs = intake ? rankProgrammes(list.filter((t) => t.kind === "training"), intake, kit, (prog?.template_name as string | null) ?? null) : [];
  const meals = intake ? rankNutrition(list.filter((t) => t.kind === "nutrition"), intake, (plan?.template_name as string | null) ?? null) : [];
  const kcal = intake ? targetKcal(intake) : null;

  const facts = intake
    ? [
        intake.sex === "female" ? "Female" : intake.sex === "male" ? "Male" : null,
        GOALS.find((g) => g.value === intake.goal)?.label,
        intake.competes ? `${programmeClass(intake.division, intake.sex) ?? intake.division ?? "Competitor"}${intake.comp_phase === "offseason" ? ", off-season" : intake.comp_phase === "prep" ? ", prep" : ""}${intake.focus ? `, ${intake.focus}` : ""}` : "Not competing",
        intake.train_days?.length ? dayList(intake.train_days) : `${wantDays(intake)} days`,
        ["cable", "pulldown", "legpress", "legcurl"].every((k) => kit.includes(k)) ? "Full gym" : "Home or small gym",
        intake.focus_areas?.length ? `Areas: ${intake.focus_areas.join(", ")}` : null,
      ].filter(Boolean)
    : [];

  return (
    <>
      <Link href={`/coach/clients/${id}`} className="small">
        ← {c.full_name || "Client"}
      </Link>
      <h1>Re-pick plan</h1>
      <ClientTabs id={c.id} active="overview" />
      {sp.done ? <p className="alert ok">Done: {first} is now on {sp.done}. It&apos;s live for them straight away.</p> : null}
      {sp.err ? <p className="alert error">{sp.err}</p> : null}
      {tErr ? <p className="alert">Templates need a quick database update first: run 0017_templates.sql in Supabase.</p> : null}
      {!intake ? (
        <p className="alert">{first} hasn&apos;t answered the sign-up questions yet, so there&apos;s nothing to match on.</p>
      ) : (
        <>
          <div className="card stack" style={{ gap: 6 }}>
            <span className="eyebrow">From {first}&apos;s sign-up</span>
            <p style={{ margin: 0, fontWeight: 600 }}>{facts.join(" · ")}</p>
            <p className="fine">Tap Use this to swap. The new plan is live for {first} straight away; the old one is kept as a draft and their logs stay as they are.</p>
          </div>
          <div className="grid2" style={{ alignItems: "start" }}>
            <Column title="Programme" now={prog?.name as string | undefined} picks={progs} clientId={id} />
            <Column
              title="Nutrition plan"
              now={(plan?.template_name as string | null) ?? (plan ? `${COACH_NAME}'s own plan` : undefined)}
              note={kcal ? `About ${kcal.toLocaleString("en-GB")} kcal a day, ${nutritionStyle(intake).toLowerCase()}, from their stats.` : "No height, weight or date of birth, so calories can't be worked out."}
              picks={meals}
              clientId={id}
            />
          </div>
        </>
      )}
    </>
  );
}

function Column({ title, now, note, picks, clientId }: { title: string; now?: string; note?: string; picks: Pick[]; clientId: string }) {
  return (
    <section className="card stack" style={{ gap: 10, minWidth: 0 }}>
      <h2 style={{ margin: 0 }}>{title}</h2>
      <p className="fine">Now: {now ?? "none yet"}</p>
      {note ? <p className="fine">{note}</p> : null}
      {picks.length ? (
        picks.map((p) => (
          <div key={p.id} className="stack" style={{ gap: 6, padding: 10, borderRadius: 12, border: `1px solid ${p.best ? "rgba(var(--pink-rgb), .5)" : "var(--line)"}` }}>
            <div className="row" style={{ justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
              <Link href={templatePath({ id: p.id, kind: title === "Programme" ? "training" : "nutrition" })} style={{ fontWeight: 700, color: "var(--fg)", minWidth: 0 }}>
                {p.name}
              </Link>
              {p.current ? <span className="chip">Current</span> : p.best ? <span className="chip pink">Best match</span> : null}
            </div>
            {p.why.length ? <span className="muted small">{p.why.join(" · ")}</span> : null}
            {p.current ? null : (
              <form action={repickPlan}>
                <input type="hidden" name="client_id" value={clientId} />
                <input type="hidden" name="template_id" value={p.id} />
                <button className="btn small">Use this</button>
              </form>
            )}
          </div>
        ))
      ) : (
        <p className="muted small" style={{ margin: 0 }}>No templates to match yet.</p>
      )}
    </section>
  );
}
