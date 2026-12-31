import { earliestSince, loadProgHistory } from "@/lib/progression-server";
import Link from "next/link";
import { exercisesFor } from "@/lib/exercise-scope";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { addWorkout, createProgramme, deleteWorkout, duplicateWorkout, setProgrammeLive } from "@/app/actions/training";
import type { Exercise, PlanExercise } from "@/lib/training";
import { Builder } from "./Builder";
import { boxesFrom } from "@/lib/features";
import { loadFeatures } from "@/lib/features-server";
import { ProgrammeEdit } from "./ProgrammeEdit";
import { WorkoutDays } from "./WorkoutDays";
import { CoachTrainDays } from "./CoachTrainDays";
import { AthleteSetup } from "./AthleteSetup";
import { readAthlete, sportShort } from "@/lib/athlete";
import { todayIn } from "@/lib/nutrition";
import { loadDaySessions, usualDays } from "@/lib/training-days-server";
import { canSwapUpperLower } from "@/lib/training-days";
import { workoutDays } from "@/lib/training";
import { WEEKDAYS } from "@/lib/cardio";
import { AiDraft, AiRevise } from "@/components/AiDraft";
import { aiEnabled } from "@/lib/ai";
import { CopiedNote, SaveAsTemplate, TemplateTools } from "@/components/TemplateTools";
import { copyTargets, sportTemplates, templateChoices } from "@/lib/templates-server";
import { PdfDownload } from "@/components/PdfDownload";
import { ClientWarmSettings, SessionBlocks } from "./WarmControls";
import { loadWorkoutLogs, workoutLogExtras } from "@/lib/workout-logs-server";
import { WorkoutLogCard } from "../WorkoutLogCard";
import { autoCooldown, autoWarmup, blockSetting, readWarmSettings } from "@/lib/warmups";

export default async function TrainingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ w?: string; drafted?: string; revised?: string; copied?: string; missing?: string; cardio?: string; log?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";

  const [{ data: progs }, { data: gym }, { data: library }, { data: recent }, templates, targets, { count: earlierLive }, inPerson, sports] = await Promise.all([
    supabase.from("programmes").select("*").eq("client_id", id).order("created_at", { ascending: false }).limit(5),
    supabase.from("gyms").select("name, equipment").eq("client_id", id).eq("is_main", true).maybeSingle(),
    exercisesFor<Exercise>(supabase, "id, name, muscle, equipment, demo_url, cues", id, { byMuscle: true }).then((data) => ({ data })),
    loadWorkoutLogs(supabase, id, { limit: 5 }).then((data) => ({ data })),
    templateChoices(supabase, "training"),
    copyTargets(supabase, me),
    supabase.from("programmes").select("id", { count: "exact", head: true }).eq("client_id", id).eq("is_live", true),
    // Sessions logged in person with them (0071_coach_logged.sql).
    loadWorkoutLogs(supabase, id, { byCoach: true, limit: 50 }),
    sportTemplates(supabase),
  ]);

  const logs = recent ?? [];
  if (sp.log && /^[0-9a-f-]{36}$/i.test(sp.log) && !logs.some((l) => l.id === sp.log)) {
    const one = await loadWorkoutLogs(supabase, id, { only: sp.log });
    if (one.length) logs.unshift(...one);
  }

  // A self-guided client's own "My workouts" (0040_own_plans.sql) isn't Adam's programme, so skip it here.
  const prog = (progs ?? []).find((p) => !p.client_made) ?? null;
  const { data: workouts } = prog
    ? await supabase.from("workouts").select("*").eq("programme_id", prog.id).order("position")
    : { data: null };
  // The week at a glance, once any session has set days.
  const week = WEEKDAYS.map((_, i) => (workouts ?? []).filter((w) => workoutDays(w).includes(i + 1)).map((w) => w.name));
  const anyDays = week.some((d) => d.length);
  const allSet = (workouts ?? []).every((w) => workoutDays(w).length);
  const current = workouts?.find((w) => w.id === sp.w) ?? workouts?.[0];
  const { data: plan } = current
    ? await supabase.from("workout_exercises").select("*").eq("workout_id", current.id).order("position")
    : { data: null };

  // Warm-ups, cool-downs and mobility (0054_warmups.sql). Before it's run, the defaults show and saving says to run it.
  const { data: cs } = await supabase.from("client_settings").select("*").eq("client_id", id).maybeSingle();
  const athlete = readAthlete((cs as Record<string, unknown> | null)?.athlete);
  const warmSettings = readWarmSettings(cs as Record<string, unknown> | null);
  const libById = new Map((library ?? []).map((e) => [e.id as string, e]));
  const session = (plan ?? []).map((p) => {
    const e = libById.get(p.exercise_id as string);
    return { name: e?.name ?? "", muscle: e?.muscle ?? null, work_sets: p.work_sets as number, equipment: (e?.equipment as string[] | null) ?? [] };
  });
  const mobilityNames = (library ?? []).filter((e) => e.muscle === "Mobility").map((e) => e.name as string);
  const extras = await workoutLogExtras(supabase, id, [...logs, ...inPerson.filter((s) => !logs.some((l) => l.id === s.id))]);

  // Training days (0056): the client's usual days and how the live programme sits on them. Hidden before the SQL is run.
  const [{ data: daysRow, error: daysErr }, { data: liveProg }, { data: who }] = await Promise.all([
    supabase.from("client_intake").select("train_days").eq("client_id", id).maybeSingle(),
    supabase.from("programmes").select("id, template_name").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("time_zone").eq("id", id).maybeSingle(),
  ]);
  const daySessions = !self && !daysErr && daysRow && liveProg ? await loadDaySessions(supabase, liveProg.id as string) : [];
  const trainDays =
    daySessions.length > 1 ? (
      <CoachTrainDays
        key={(daysRow?.train_days as number[] | null)?.join() ?? "none"}
        clientId={c.id}
        first={first}
        saved={(daysRow?.train_days as number[] | null) ?? null}
        sessions={daySessions}
        suggested={await usualDays(supabase, id, (who?.time_zone as string | null) ?? null)}
        canSwap={canSwapUpperLower(liveProg?.template_name as string | null, daySessions)}
      />
    ) : null;

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="training" self={self} />
      {sp.drafted ? <p className="alert ok small" style={{ margin: 0 }}>AI draft ready below. Check every session, then make it live when you&apos;re happy.</p> : null}
      {sp.revised ? <p className="alert ok small" style={{ margin: 0 }}>Revised. Have a look over it.</p> : null}

      <CopiedNote name={sp.copied} missing={sp.missing} cardio={sp.cardio} what="programme" />

      <AiDraft kind="training" clientId={c.id} first={first} aiOn={aiEnabled()} />
      {trainDays}
      <AthleteSetup clientId={c.id} first={first} initial={athlete} templates={sports} today={todayIn((who?.time_zone as string | null) ?? null)} hasCurrent={!!prog} />
      <TemplateTools kind="training" clientId={c.id} planId={prog?.id ?? null} first={first} templates={templates} targets={targets} open={!prog && !!templates?.length} />

      {!prog ? (
        <div className="card">
          <h2>No programme yet</h2>
          <p className="muted" style={{ margin: 0 }}>
            Start one and add {first}&apos;s sessions. They won&apos;t see anything until you make it live.
          </p>
          <form action={createProgramme}>
            <input type="hidden" name="client_id" value={c.id} />
            <button className="btn primary">Start a programme</button>
          </form>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <span className="eyebrow">{prog.is_live ? `Live: ${first} can see this` : `Draft: ${first} can't see this yet`}</span>
                <h2>{prog.name}</h2>
                {!prog.is_live && earlierLive ? <p className="muted small" style={{ margin: "4px 0 0" }}>{first} keeps their earlier programme until you make this one live.</p> : null}
                {prog.notes ? <p className="muted small" style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{prog.notes}</p> : null}
              </div>
              <form action={setProgrammeLive}>
                <input type="hidden" name="programme_id" value={prog.id} />
                <input type="hidden" name="live" value={prog.is_live ? "false" : "true"} />
                <button className={`btn${prog.is_live ? "" : " primary"}`}>{prog.is_live ? "Hide from client" : `Make live for ${first}`}</button>
              </form>
            </div>
            <ProgrammeEdit id={prog.id} name={prog.name} notes={prog.notes} first={first} />
            {aiEnabled() && workouts?.length ? <AiRevise key={sp.revised ?? "r"} programmeId={prog.id} workoutId={current?.id} live={!!prog.is_live} first={first} /> : null}
            <div className="wtabs">
              {(workouts ?? []).map((w) => (
                <Link key={w.id} href={`/coach/clients/${c.id}/training?w=${w.id}`} aria-current={w.id === current?.id ? "page" : undefined}>
                  {w.name}
                </Link>
              ))}
              <form action={addWorkout}>
                <input type="hidden" name="programme_id" value={prog.id} />
                <button className="link">+ Add a session</button>
              </form>
              {current ? (
                <form action={duplicateWorkout}>
                  <input type="hidden" name="workout_id" value={current.id} />
                  <button className="link">Duplicate {current.name}</button>
                </form>
              ) : null}
            </div>
            {anyDays ? (
              <div className="week-plan" aria-label={`${first}'s week`}>
                {WEEKDAYS.map((d, i) => {
                  const on = [...week[i], sportShort(athlete, i + 1)].filter(Boolean);
                  return (
                    <div key={d} className={on.length ? "on" : undefined}>
                      <b>{d}</b>
                      <span>{on.length ? on.join(", ") : allSet ? "Rest" : "–"}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}
            {current ? <WorkoutDays key={current.id} workoutId={current.id} initial={workoutDays(current)} first={first} /> : null}
            {current ? (
              <SessionBlocks
                key={`wb-${current.id}`}
                workoutId={current.id}
                warmup={blockSetting(current.warmup)}
                cooldown={blockSetting(current.cooldown)}
                autoWarm={autoWarmup(session, current.name)}
                autoCool={autoCooldown(session)}
                extraNames={mobilityNames}
                settings={warmSettings}
              />
            ) : null}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              {templates !== null ? <SaveAsTemplate kind="training" clientId={c.id} planId={prog.id} /> : null}
              <PdfDownload href={`/api/pdf?client=${c.id}&kind=programme&programme=${prog.id}`} label="Programme PDF" text />
              {current ? <PdfDownload href={`/api/pdf?client=${c.id}&kind=workout&workout=${current.id}`} label={`${current.name} PDF`} text /> : null}
            </div>
          </div>

          {current ? (
            <>
              <Builder
                key={`${current.id}-${sp.revised ?? ""}`}
                workoutId={current.id}
                workoutName={current.name}
                initial={(plan ?? []) as unknown as PlanExercise[]}
                library={(library ?? []) as Exercise[]}
                gymName={gym?.name ?? null}
                gymKit={gym?.equipment ?? null}
                clientFirst={first}
                athlete={!!athlete}
                boxes={boxesFrom(await loadFeatures(supabase, id))}
                progHist={await loadProgHistory(supabase, id, (plan ?? []).map((p) => libById.get(p.exercise_id as string)?.name as string), earliestSince(plan ?? []))}
              />
              {(workouts ?? []).length > 1 ? (
                <form action={deleteWorkout}>
                  <input type="hidden" name="workout_id" value={current.id} />
                  <button className="link small" style={{ color: "var(--muted)" }}>
                    Delete this session
                  </button>
                </form>
              ) : null}
            </>
          ) : null}
        </>
      )}

      <ClientWarmSettings clientId={c.id} initial={warmSettings} first={first} />

      {inPerson.length ? (
        <details className="card fold" open={inPerson.some((l) => l.id === sp.log)}>
          <summary>
            <h2>Sessions with you</h2>
            <span className="sum">{inPerson.length === 50 ? "last 50" : inPerson.length}</span>
          </summary>
          <div className="fold-body stack">
            {inPerson.map((l) => (
              <WorkoutLogCard key={l.id} log={l} clientId={c.id} first={first} tz={(who?.time_zone as string | null) ?? null} x={extras} highlight={l.id === sp.log} />
            ))}
          </div>
        </details>
      ) : null}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Recent workouts</h2>
          <Link href={`/coach/clients/${c.id}/diary`} className="small">
            All in Diary ›
          </Link>
        </div>
        {!logs?.length ? (
          <p className="muted" style={{ margin: 0 }}>
            Nothing logged yet.
          </p>
        ) : (
          logs.map((l) => <WorkoutLogCard key={l.id} log={l} clientId={c.id} first={first} tz={(who?.time_zone as string | null) ?? null} x={extras} highlight={l.id === sp.log} />)
        )}
        <p className="muted small" style={{ margin: 0 }}>
          A + after a set means they did the intensifier. Videos clear after 8 weeks unless you tap Keep.
        </p>
      </div>
    </>
  );
}
