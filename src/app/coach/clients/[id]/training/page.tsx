import Link from "next/link";
import { exercisesFor } from "@/lib/exercise-scope";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { addWorkout, createProgramme, deleteWorkout, keepSetVideo, markLogSeen, setProgrammeLive } from "@/app/actions/training";
import type { Exercise, PlanExercise } from "@/lib/training";
import { Builder } from "./Builder";
import { ProgrammeEdit } from "./ProgrammeEdit";
import { WorkoutDays } from "./WorkoutDays";
import { CoachTrainDays } from "./CoachTrainDays";
import { loadDaySessions, usualDays } from "@/lib/training-days-server";
import { canSwapUpperLower } from "@/lib/training-days";
import { partsText, workoutDays, type IntensifierPart } from "@/lib/training";
import { WEEKDAYS } from "@/lib/cardio";
import { AiDraft } from "@/components/AiDraft";
import { aiEnabled } from "@/lib/ai";
import { CopiedNote, TemplateTools } from "@/components/TemplateTools";
import { templateChoices } from "@/lib/templates-server";
import { PdfDownload } from "@/components/PdfDownload";
import { ClientWarmSettings, SessionBlocks } from "./WarmControls";
import { clipsWithEarlier } from "@/lib/set-videos-server";
import { autoCooldown, autoWarmup, blockSetting, readWarmSettings, type WarmDone } from "@/lib/warmups";

export default async function TrainingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ w?: string; drafted?: string; copied?: string; missing?: string; cardio?: string; log?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";

  // Drops and mini-sets come with 0024_intensifier_logs.sql; read without them until it's run.
  // "added" (sets and exercises the client added on the day) comes with 0050_client_extras.sql.
  // ?log= (from the Overview) makes sure that workout is shown, even if it's older than the last 5.
  const recentLogs = (cols: "all" | "parts" | "basic", only?: string) => {
    const q = supabase
      .from("workout_logs")
      .select(
        cols === "all"
          ? "id, workout_name, started_at, finished_at, client_note, coach_seen_at, set_logs(exercise_name, set_kind, set_number, weight_kg, reps, intensifier_done, video_path, intensifier_parts, added)"
          : cols === "parts"
            ? "id, workout_name, started_at, finished_at, client_note, coach_seen_at, set_logs(exercise_name, set_kind, set_number, weight_kg, reps, intensifier_done, video_path, intensifier_parts)"
            : "id, workout_name, started_at, finished_at, client_note, coach_seen_at, set_logs(exercise_name, set_kind, set_number, weight_kg, reps, intensifier_done, video_path)",
      )
      .eq("client_id", id);
    return only ? q.eq("id", only) : q.order("started_at", { ascending: false }).limit(5);
  };
  const withFallback = (only?: string) =>
    recentLogs("all", only).then(async (r) => (r.error ? ((await recentLogs("parts", only)).error ? recentLogs("basic", only) : recentLogs("parts", only)) : r));
  const [{ data: progs }, { data: gym }, { data: library }, { data: recent }, templates, { count: earlierLive }] = await Promise.all([
    supabase.from("programmes").select("*").eq("client_id", id).order("created_at", { ascending: false }).limit(5),
    supabase.from("gyms").select("name, equipment").eq("client_id", id).eq("is_main", true).maybeSingle(),
    exercisesFor<Exercise>(supabase, "id, name, muscle, equipment, demo_url, cues", id, { byMuscle: true }).then((data) => ({ data })),
    withFallback(),
    templateChoices(supabase, "training"),
    supabase.from("programmes").select("id", { count: "exact", head: true }).eq("client_id", id).eq("is_live", true),
  ]);

  const logs = recent ?? [];
  if (sp.log && /^[0-9a-f-]{36}$/i.test(sp.log) && !logs.some((l) => l.id === sp.log)) {
    const { data: one } = await withFallback(sp.log);
    if (one?.length) logs.unshift(...one);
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
  const warmSettings = readWarmSettings(cs as Record<string, unknown> | null);
  const libById = new Map((library ?? []).map((e) => [e.id as string, e]));
  const session = (plan ?? []).map((p) => {
    const e = libById.get(p.exercise_id as string);
    return { name: e?.name ?? "", muscle: e?.muscle ?? null, work_sets: p.work_sets as number, equipment: (e?.equipment as string[] | null) ?? [] };
  });
  const mobilityNames = (library ?? []).filter((e) => e.muscle === "Mobility").map((e) => e.name as string);
  const warmLogs = new Map<string, WarmDone>();
  if (logs.length) {
    const { data } = await supabase.from("workout_logs").select("id, warm_done").in("id", logs.map((l) => l.id));
    (data ?? []).forEach((r) => r.warm_done && warmLogs.set(r.id as string, r.warm_done as WarmDone));
  }
  const warmText = (d: WarmDone | undefined) =>
    d
      ? (["warmup", "cooldown", "mobility"] as const)
          .filter((k) => d[k])
          .map((k) => `${k === "warmup" ? "Warm-up" : k === "cooldown" ? "Cool-down" : "Mobility"} ${d[k] === "done" ? "✓" : d[k] === "part" ? "partly" : "skipped"}`)
          .join(" · ")
      : "";

  // Signed links for any set videos in the recent logs (valid for an hour).
  const paths = (logs ?? []).flatMap((l) => l.set_logs.map((s) => s.video_path).filter((p): p is string => !!p));
  const signed: Record<string, string> = {};
  if (paths.length) {
    const { data } = await supabase.storage.from("set-videos").createSignedUrls(paths, 3600);
    data?.forEach((d) => {
      if (d.path && d.signedUrl) signed[d.path] = d.signedUrl;
    });
  }
  // Clips with an earlier video of the same exercise get a Compare button.
  const comparable = await clipsWithEarlier(supabase, id, paths);
  // Which clips Adam has kept past the 8-week tidy-up (needs 0035_set_video_cleanup.sql).
  const kept = new Set<string>();
  let canKeep = false;
  if (paths.length) {
    const { data, error } = await supabase.from("set_logs").select("video_path, video_keep").in("video_path", paths);
    canKeep = !error;
    data?.forEach((r) => r.video_keep && kept.add(r.video_path as string));
  }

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

      <CopiedNote name={sp.copied} missing={sp.missing} cardio={sp.cardio} what="programme" />

      <AiDraft kind="training" clientId={c.id} first={first} aiOn={aiEnabled()} />
      {trainDays}
      <TemplateTools kind="training" clientId={c.id} planId={prog?.id ?? null} first={first} templates={templates} open={!prog && !!templates?.length} />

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
            </div>
            {anyDays ? (
              <div className="week-plan" aria-label={`${first}'s week`}>
                {WEEKDAYS.map((d, i) => (
                  <div key={d} className={week[i].length ? "on" : undefined}>
                    <b>{d}</b>
                    <span>{week[i].length ? week[i].join(", ") : allSet ? "Rest" : "–"}</span>
                  </div>
                ))}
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
              <PdfDownload href={`/api/pdf?client=${c.id}&kind=programme&programme=${prog.id}`} label="Programme PDF" text />
              {current ? <PdfDownload href={`/api/pdf?client=${c.id}&kind=workout&workout=${current.id}`} label={`${current.name} PDF`} text /> : null}
            </div>
          </div>

          {current ? (
            <>
              <Builder
                key={current.id}
                workoutId={current.id}
                workoutName={current.name}
                initial={(plan ?? []) as unknown as PlanExercise[]}
                library={(library ?? []) as Exercise[]}
                gymName={gym?.name ?? null}
                gymKit={gym?.equipment ?? null}
                clientFirst={first}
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

      <div className="card">
        <h2>Recent workouts</h2>
        {!logs?.length ? (
          <p className="muted" style={{ margin: 0 }}>
            Nothing logged yet.
          </p>
        ) : (
          logs.map((l) => {
            const byEx = new Map<string, typeof l.set_logs>();
            l.set_logs
              .filter((s) => s.set_kind === "work")
              .sort((a, b) => a.set_number - b.set_number)
              .forEach((s) => byEx.set(s.exercise_name, [...(byEx.get(s.exercise_name) ?? []), s]));
            const mins = l.finished_at ? Math.round((+new Date(l.finished_at) - +new Date(l.started_at)) / 60000) : null;
            return (
              <div key={l.id} id={`log-${l.id}`} className={`bx${l.id === sp.log ? " bx-hl" : ""}`}>
                <div className="bx-head">
                  <div>
                    <b>{l.workout_name}</b>
                    <div className="muted small">
                      {new Date(l.started_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      {mins ? ` · ${mins} min` : ""}
                    </div>
                    {warmText(warmLogs.get(l.id)) ? <div className="muted small">{warmText(warmLogs.get(l.id))}</div> : null}
                  </div>
                  {l.coach_seen_at ? (
                    <span className="chip">Seen</span>
                  ) : (
                    <form action={markLogSeen}>
                      <input type="hidden" name="log_id" value={l.id} />
                      <button className="mini pink">Mark as seen</button>
                    </form>
                  )}
                </div>
                {l.client_note ? <p className="small" style={{ margin: 0 }}>“{l.client_note}”</p> : null}
                <div className="tbl-wrap">
                  <table className="table">
                    <tbody>
                      {[...byEx.entries()].map(([name, sets]) => {
                        const isAdded = (s: unknown) => !!(s as { added?: boolean }).added;
                        const wholeAdded = sets.every(isAdded);
                        return (
                        <tr key={name}>
                          <td>
                            {name}
                            {wholeAdded ? <span className="muted small"> · added by {first}</span> : null}
                          </td>
                          <td className="num muted">
                            {sets
                              .map((s) => {
                                const extra = partsText((s as { intensifier_parts?: IntensifierPart[] | null }).intensifier_parts);
                                return `${s.weight_kg ?? "BW"}×${s.reps ?? "–"}${extra ? ` (⚡ ${extra})` : s.intensifier_done ? "+" : ""}${!wholeAdded && isAdded(s) ? " (extra set)" : ""}`;
                              })
                              .join(", ")}
                          </td>
                          <td>
                            {sets
                              .filter((s) => s.video_path && signed[s.video_path])
                              .map((s) => (
                                <span key={s.set_number} className="row" style={{ gap: 4, flexWrap: "nowrap", display: "inline-flex", marginRight: 6 }}>
                                  <a className="mini pink" href={signed[s.video_path!]} target="_blank" rel="noopener">
                                    ▶ Set {s.set_number}
                                  </a>
                                  {comparable.has(s.video_path!) ? (
                                    <Link className="mini pink" href={`/coach/clients/${id}/compare?v=${encodeURIComponent(s.video_path!)}&log=${l.id}`} title="Side by side with an earlier video of this exercise">
                                      ⇆ Compare
                                    </Link>
                                  ) : null}
                                  {canKeep ? (
                                    <form action={keepSetVideo}>
                                      <input type="hidden" name="path" value={s.video_path!} />
                                      <input type="hidden" name="keep" value={kept.has(s.video_path!) ? "0" : "1"} />
                                      <button className={`mini${kept.has(s.video_path!) ? " done" : ""}`} title={kept.has(s.video_path!) ? "Kept. Tap to let it clear after 8 weeks" : "Keep this video past 8 weeks"}>
                                        {kept.has(s.video_path!) ? "Kept ✓" : "Keep"}
                                      </button>
                                    </form>
                                  ) : null}
                                </span>
                              ))}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
        <p className="muted small" style={{ margin: 0 }}>
          A + after a set means they did the intensifier. Videos clear after 8 weeks unless you tap Keep.
        </p>
      </div>
    </>
  );
}
