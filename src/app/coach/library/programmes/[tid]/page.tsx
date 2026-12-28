import Link from "next/link";
import { exercisesFor } from "@/lib/exercise-scope";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { LibraryTabs } from "@/components/LibraryTabs";
import { addTemplateSession, deleteTemplate, deleteTemplateSession, duplicateTemplate, duplicateTemplateSession } from "@/app/actions/templates";
import { daysPerWeek, GYM_PLAN_TAG, resolveExercises, trainingBody, WEEK_NOTES, type Template } from "@/lib/templates";
import { copyTargets } from "@/lib/templates-server";
import { WEEKDAYS } from "@/lib/cardio";
import type { Exercise, PlanExercise } from "@/lib/training";
import { TemplateMeta } from "../../TemplateMeta";
import { CopyToClient } from "../../CopyToClient";
import { TemplateSession } from "./TemplateSession";
import { templateAnswers } from "@/lib/schemas";
import { draftChecks, fitAnswers } from "@/lib/template-brief";
import { PrintPlan } from "./PrintPlan";
import { autoCooldown, autoWarmup } from "@/lib/warmups";
import { boxesFrom } from "@/lib/features";
import { loadFeatures } from "@/lib/features-server";
import { CardioEditor } from "@/app/coach/clients/[id]/cardio/CardioEditor";

export default async function ProgrammeTemplatePage({ params, searchParams }: { params: Promise<{ tid: string }>; searchParams: Promise<{ w?: string; saved?: string; dup?: string; drafted?: string }> }) {
  const { tid } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const { data: t } = await supabase.from("templates").select("*").eq("id", tid).eq("kind", "training").maybeSingle<Template>();
  if (!t) notFound();
  const [{ data: library }, clients] = await Promise.all([
    exercisesFor<Exercise>(supabase, "id, name, muscle, equipment, demo_url, cues", null, { byMuscle: true }).then((data) => ({ data })),
    copyTargets(supabase, me),
  ]);
  const body = trainingBody(t.body);
  // Seed SQL can name exercises rather than give ids: match them to the library here.
  const { workouts, missing } = resolveExercises(body, (library ?? []) as Exercise[]);
  const index = Math.min(Math.max(0, Number(sp.w) || 0), workouts.length - 1);
  const current = workouts[index];
  const week = WEEKDAYS.map((_, i) => workouts.filter((w) => w.weekdays.includes(i + 1)).map((w) => w.name));
  const anyDays = week.some((d) => d.length);
  const allSet = workouts.every((w) => w.weekdays.length);
  const days = daysPerWeek(body);
  // Built with AI: measure what's here now against the answers it came from.
  const asked = body.brief ? templateAnswers.safeParse(body.brief) : null;
  const checks = asked?.success ? draftChecks({ workouts }, fitAnswers(asked.data), (library ?? []) as Exercise[]) : null;
  // Muscles and kit for the open session, to show its automatic warm-up and cool-down.
  const byId = new Map(((library ?? []) as Exercise[]).map((e) => [e.id, e]));
  const session = (current?.exercises ?? []).map((e) => {
    const x = byId.get(e.exercise_id);
    return { name: x?.name ?? "", muscle: x?.muscle, equipment: x?.equipment, work_sets: e.work_sets };
  });
  const mobilityNames = ((library ?? []) as Exercise[]).filter((e) => e.muscle === "Mobility").map((e) => e.name);

  // Made to print: printing comes before copying onto a client.
  const gymPlan = t.tags.includes(GYM_PLAN_TAG);
  const print = <PrintPlan templateId={t.id} weeks={body.week_notes ?? WEEK_NOTES} empty={!workouts.some((w) => w.exercises.length)} />;

  return (
    <>
      <Link href="/coach/library/programmes" className="small">
        ← All programmes
      </Link>
      <h1>
        {t.name}
        <span>Programme template</span>
      </h1>
      <LibraryTabs active="programmes" />
      <form action={duplicateTemplate} className="row" style={{ justifyContent: "flex-end", margin: 0 }}>
        <input type="hidden" name="template_id" value={t.id} />
        <button className="btn small">Duplicate template</button>
      </form>
      {sp.dup ? (
        <p className="alert ok small" role="status" style={{ margin: 0 }}>
          This is your copy. Rename it below and make your changes. The original hasn&apos;t changed.
        </p>
      ) : null}
      {sp.saved ? (
        <p className="alert ok small" role="status" style={{ margin: 0 }}>
          Saved as a template. Give it a name and tags so it&apos;s easy to find. The client&apos;s own programme hasn&apos;t changed.
        </p>
      ) : null}
      {missing.length ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          Not in your exercise library, so left out: {missing.join(", ")}. Add them in Library, Exercises (same name), or swap them here.
        </p>
      ) : null}

      {checks ? (
        <details className="card fold" open={!!sp.drafted}>
          <summary>
            <h2>Checked against your answers</h2>
            <span className="sum">{checks.every((c) => c.ok) ? "All fine" : `${checks.filter((c) => !c.ok).length} to look at`}</span>
          </summary>
          <div className="fold-body">
            <ul className="tb-checks">
              {checks.map((c) => (
                <li key={c.text} className={c.ok ? undefined : "off"}>
                  <span aria-label={c.ok ? "Fine" : "Check this"}>{c.ok ? "✓" : "!"}</span>
                  {c.text}
                </li>
              ))}
            </ul>
            <p className="muted small" style={{ margin: 0 }}>
              An AI draft to edit, so read it through before you use it.{" "}
              <Link href={`/coach/library/programmes/ai?from=${t.id}`}>Change the answers and draft another</Link>
            </p>
          </div>
        </details>
      ) : null}
      {gymPlan ? print : null}

      <div className="card">
        <span className="eyebrow">Copy onto a client</span>
        <CopyToClient kind="training" templateId={t.id} clients={clients} hasCardio={!!body.cardio} />
      </div>

      {gymPlan ? null : print}

      <TemplateMeta t={t} notes={body.notes} />

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Sessions</h2>
          <span className="muted small">
            {days} {days === 1 ? "day" : "days"} a week
          </span>
        </div>
        <div className="wtabs">
          {workouts.map((w, i) => (
            <Link key={i} href={`?w=${i}`} aria-current={i === index ? "page" : undefined}>
              {w.name}
            </Link>
          ))}
          {workouts.length < 14 ? (
            <form action={addTemplateSession}>
              <input type="hidden" name="template_id" value={t.id} />
              <button className="link">+ Add a session</button>
            </form>
          ) : null}
          {current && workouts.length < 14 ? (
            <form action={duplicateTemplateSession}>
              <input type="hidden" name="template_id" value={t.id} />
              <input type="hidden" name="index" value={index} />
              <button className="link">Duplicate {current.name}</button>
            </form>
          ) : null}
        </div>
        {anyDays ? (
          <div className="week-plan" aria-label="The week">
            {WEEKDAYS.map((d, i) => (
              <div key={d} className={week[i].length ? "on" : undefined}>
                <b>{d}</b>
                <span>{week[i].length ? week[i].join(", ") : allSet ? "Rest" : "–"}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {current ? (
        <>
          <TemplateSession
            key={index}
            templateId={t.id}
            index={index}
            name={current.name}
            weekdays={current.weekdays}
            exercises={current.exercises as PlanExercise[]}
            library={(library ?? []) as Exercise[]}
            warmup={current.warmup ?? null}
            cooldown={current.cooldown ?? null}
            autoWarm={autoWarmup(session, current.name)}
            autoCool={autoCooldown(session)}
            mobilityNames={mobilityNames}
            boxes={boxesFrom(await loadFeatures(supabase))}
          />
          {workouts.length > 1 ? (
            <form action={deleteTemplateSession}>
              <input type="hidden" name="template_id" value={t.id} />
              <input type="hidden" name="index" value={index} />
              <button className="link small" style={{ color: "var(--muted)" }}>
                Delete this session
              </button>
            </form>
          ) : null}
        </>
      ) : null}

      <h2 style={{ marginBottom: 0 }}>Cardio with this programme</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Optional. Leave minutes empty and no sessions for none.
      </p>
      <CardioEditor
        templateId={t.id}
        first="the client"
        plan={body.cardio}
        sessions={(body.cardio?.sessions ?? []).map((s, i) => ({ ...s, id: `t${i}`, position: i }))}
      />

      <div className="tactions">
        <details className="danger-zone">
          <summary>Delete template</summary>
          <form action={deleteTemplate} style={{ marginTop: 8 }}>
            <input type="hidden" name="template_id" value={t.id} />
            <button className="btn">Yes, delete it</button>
            <p className="muted small">Clients you copied it onto keep their own copy.</p>
          </form>
        </details>
      </div>
    </>
  );
}
