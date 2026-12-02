"use client";

import { createPortal } from "react-dom";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { finishWorkout } from "@/app/actions/training";
import { setOwnIntensifier } from "@/app/actions/own-plans";
import { IntensifierPanel } from "@/components/IntensifierPanel";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MAX_VIDEO_SECONDS, VideoTooLong, shrinkVideo } from "@/lib/shrink-video";
import { DemoPlayer } from "@/components/DemoPlayer";
import { InfoButton, MuscleChips } from "@/components/ExerciseGuide";
import type { MuscleKey } from "@/lib/muscles";
import { clearDraft, hasProgress, putDraft, updateDraft, useDraft, type AddedExercise, type DraftPart, type DraftRow } from "@/lib/workout-draft";
import { ExerciseSearch, type LibExercise } from "@/components/ExerciseSearch";
import { SETS, isAbs, workingSets } from "@/lib/own-plans";
import { WarmBlock, type BlockKind } from "./WarmBlock";
import { RAMP_HINTS, type Block, type Move, type WarmDone } from "@/lib/warmups";
import { type Intensifier, effortText, groupName, intensifierParts, intensifierSteps, intensifierText, partsText, repsText, setLabels, INTENSIFIERS, type IntensifierPart, type PlanExercise } from "@/lib/training";
import { COACH_NAME, HE } from "@/lib/brand";

export type TrackerExercise = PlanExercise & {
  id: string;
  name: string;
  exercise_id: string;
  has_demo: boolean;
  cues: string | null;
  last: Record<string, string>; // "work1" -> "90 × 10"
  lastParts: Record<string, IntensifierPart[]>; // "work3" -> drops / mini-sets last time
  swappedFrom?: string | null; // holiday mode: the exercise this replaces
  muscle?: string | null;
  /** Muscles worked (0061_exercise_guides.sql). */
  main?: MuscleKey[];
  also?: MuscleKey[];
  /** Working sets in the plan. Anything above this was added by the client today. */
  planned?: number;
  /** An exercise the client added today, not in the plan. */
  added?: boolean;
  /** Build-up sets added automatically: show "about half your working weight" hints. */
  rampHints?: boolean;
};

/** The exercise library, for adding an exercise mid-session. */
export type TrackerLibExercise = LibExercise & { has_demo: boolean; cues: string | null };

type Part = DraftPart;
type Row = DraftRow;
/** Videos a client can send in one workout, to keep uploads and storage sensible. */
const MAX_VIDEOS = 6;
const num = (v: string) => (v.trim() === "" || isNaN(Number(v)) ? null : Number(v));
/** Round to the nearest 0.5 kg for a suggested drop weight. */
const half = (n: number) => Math.round(n * 2) / 2;
const key = (exId: string, kind: "warmup" | "work", n: number) => `${exId}:${kind}:${n}`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function Tracker({
  workoutId,
  name,
  notes,
  exercises: plannedList,
  userId,
  holidayNote,
  videos = true,
  extra,
  library,
  action,
  blocks,
  moveDemos = {},
  ownIntensifiers = false,
}: {
  /** The client's own (or empty) workout: they can set an intensifier on each exercise from here. */
  ownIntensifiers?: boolean;
  /** Warm-up, cool-down and Adam's extra mobility for this session. */
  blocks?: { warm: Block | null; cool: Block | null; mobility: Block | null };
  /** Library exercise id by lower-case name, for moves that have a demo. */
  moveDemos?: Record<string, string>;
  workoutId: string;
  name: string;
  notes: string | null;
  exercises: TrackerExercise[];
  /** When given, the client can add exercises for this session only (Adam's programme doesn't change). */
  library?: TrackerLibExercise[];
  userId: string;
  holidayNote?: string | null;
  /** Videos to Adam. Off for self-guided clients, who don't get form feedback. */
  videos?: boolean;
  /** Shown above Finish: a self-guided client's "Add an exercise". */
  extra?: ReactNode;
  /** Small button beside the workout name (the download arrow). */
  action?: ReactNode;
}) {
  // Everything typed is kept on the phone (see workout-draft.ts), so leaving the page or closing the app doesn't lose it.
  const draft = useDraft(userId, workoutId);
  const rows = draft?.rows ?? {};
  const note = draft?.note ?? "";
  const rest = draft?.rest ?? null;
  const [panel, setPanel] = useState<{ ex: TrackerExercise; set: number } | null>(null);
  const [demoFor, setDemoFor] = useState<{ exercise_id: string; name: string; cues: string | null } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const openedAt = useRef(new Date().toISOString());
  const fileFor = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  // Own workouts: the intensifier being set for one exercise, saved to the workout on Done.
  const [intEdit, setIntEdit] = useState<{ rowId: string; name: string; intensifier: Intensifier | null; on: "last" | "all" } | null>(null);
  const [intSaving, startInt] = useTransition();
  const router = useRouter();
  function saveIntensifier() {
    if (!intEdit) return;
    const edit = intEdit;
    startInt(async () => {
      const res = await setOwnIntensifier({ workoutId, rowId: edit.rowId, intensifier: edit.intensifier, intensifier_on: edit.on });
      if (res.error) setError(res.error);
      setIntEdit(null);
      router.refresh();
    });
  }
  const [addBusy, setAddBusy] = useState(false);
  // Sets and exercises added today live in the draft on the phone, so they're there after leaving the page too.
  const extraSets = draft?.extra;
  const addedList = draft?.added;
  const exercises = useMemo<TrackerExercise[]>(() => {
    const more = (id: string) => extraSets?.[id] ?? 0;
    return [
      ...plannedList.map((e) => ({ ...e, planned: e.work_sets, work_sets: e.work_sets + more(e.id) })),
      ...(addedList ?? []).map((a) => addedExercise(a, more(`add-${a.uid}`))),
    ];
  }, [plannedList, extraSets, addedList]);
  const labels = setLabels(exercises);
  const total = useMemo(() => exercises.reduce((a, e) => a + e.warmup_sets + e.work_sets, 0), [exercises]);
  const working = workingSets(exercises);
  const change = (fn: Parameters<typeof updateDraft>[2]) => updateDraft(userId, { workoutId, name, startedAt: openedAt.current, total }, fn);
  useEffect(() => {
    // Keep the "x of y sets" on the in-progress bar right after a set is added or removed.
    if (draft && draft.total !== total) change((d) => d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, total]);
  const capText = `That would take you past ${SETS.max} working sets, which is plenty for one session. Abs don't count, so you can still add those.`;

  function addSet(e: TrackerExercise) {
    setError(null);
    if (!isAbs(e) && working + 1 > SETS.max) return setError(capText);
    change((d) => ({ ...d, extra: { ...d.extra, [e.id]: (d.extra?.[e.id] ?? 0) + 1 } }));
  }
  function removeSet(e: TrackerExercise) {
    const k = key(e.id, "work", e.work_sets);
    change((d) => {
      const rows2 = { ...d.rows };
      delete rows2[k];
      return { ...d, rows: rows2, extra: { ...d.extra, [e.id]: (d.extra?.[e.id] ?? 0) - 1 } };
    });
  }
  async function addExercise(ex: TrackerLibExercise) {
    setError(null);
    const abs = isAbs(ex);
    if (!abs && working + SETS.sets > SETS.max) return setError(capText);
    setAddBusy(true);
    // Last time's numbers for it, if they've done it before.
    const last: Record<string, string> = {};
    try {
      const { data } = await createClient()
        .from("set_logs")
        .select("set_kind, set_number, weight_kg, reps, log_id")
        .eq("client_id", userId)
        .eq("exercise_name", ex.name)
        .order("created_at", { ascending: false })
        .limit(40);
      const logId = data?.[0]?.log_id;
      (data ?? []).filter((s) => s.log_id === logId).forEach((s) => (last[`${s.set_kind}${s.set_number}`] = `${s.weight_kg ?? "BW"} × ${s.reps ?? "–"}`));
    } catch {
      // No signal: it still goes in, just without last time's numbers.
    }
    const a: AddedExercise = { uid: crypto.randomUUID().slice(0, 8), exercise_id: ex.id, name: ex.name, muscle: ex.muscle, has_demo: ex.has_demo, cues: ex.cues, last };
    change((d) => ({ ...d, added: [...(d.added ?? []), a] }));
    setAddBusy(false);
    setAdding(false);
  }
  function removeExercise(e: TrackerExercise) {
    change((d) => {
      const rows2 = Object.fromEntries(Object.entries(d.rows).filter(([k]) => !k.startsWith(`${e.id}:`)));
      const extra2 = { ...d.extra };
      delete extra2[e.id];
      return { ...d, rows: rows2, extra: extra2, added: (d.added ?? []).filter((a) => `add-${a.uid}` !== e.id) };
    });
  }
  // Warm-up, cool-down and mobility: ticks live in the draft too. They aren't sets, so the set count ignores them.
  const warm = draft?.warm ?? {};
  const skipped = draft?.skipped ?? [];
  const tickMove = (k: string) => change((d) => ({ ...d, warm: { ...d.warm, [k]: !d.warm?.[k] } }));
  const skipBlock = (kind: BlockKind) => (skip: boolean) =>
    change((d) => ({ ...d, skipped: skip ? [...new Set([...(d.skipped ?? []), kind])] : (d.skipped ?? []).filter((x) => x !== kind) }));
  const demoId = (m: Move) => moveDemos[m.name.toLowerCase()];
  const blockFor = (kind: BlockKind, block: Block | null | undefined, note?: string | null) =>
    block ? (
      <WarmBlock
        kind={kind}
        block={block}
        ticked={warm}
        skipped={skipped.includes(kind)}
        onTick={tickMove}
        onSkip={skipBlock(kind)}
        hasDemo={(m) => !!demoId(m)}
        onDemo={(m) => demoId(m) && setDemoFor({ exercise_id: demoId(m)!, name: m.name, cues: null })}
        note={note}
        adam={videos}
      />
    ) : null;
  function warmDone(): WarmDone | null {
    const out: WarmDone = {};
    (["warmup", "cooldown", "mobility"] as const).forEach((kind) => {
      const b = kind === "warmup" ? blocks?.warm : kind === "cooldown" ? blocks?.cool : blocks?.mobility;
      if (!b) return;
      const count = b.steps.flatMap((s) => s.moves).length;
      const ticked = Array.from({ length: count }, (_, i) => !!warm[`${kind}:${i}`]).filter(Boolean).length;
      out[kind] = ticked === count ? "done" : ticked ? "part" : kind !== "mobility" ? "skipped" : undefined;
      if (!out[kind]) delete out[kind];
    });
    return Object.keys(out).length ? out : null;
  }
  const rampNote = exercises.some((e) => e.rampHints) ? "Then your first lift starts with 2 lighter build-up sets (W1, W2). They don't count as working sets." : null;

  const setRest = (r: { end: number; total: number } | null) => change((d) => ({ ...d, rest: r }));
  const setNote = (v: string) => change((d) => ({ ...d, note: v }));

  useEffect(() => {
    if (!rest) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [rest]);
  const restLeft = rest ? Math.max(0, Math.ceil((rest.end - now) / 1000)) : 0;
  useEffect(() => {
    if (rest && restLeft === 0) {
      // Only buzz if it ran out just now, not if it ran out while they were on another page.
      if (navigator.vibrate && Date.now() - rest.end < 3000) navigator.vibrate([200, 100, 200]);
      setRest(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rest, restLeft]);

  const blank: Row = { weight: "", reps: "", done: false, int: false, parts: [], video: null };
  const row = (k: string): Row => rows[k] ?? blank;
  // Works from the latest rows, so a video finishing in the background (even after they've left the page) doesn't undo numbers typed meanwhile.
  const set = (k: string, patch: Partial<Row>) => change((d) => ({ ...d, rows: { ...d.rows, [k]: { ...(d.rows[k] ?? blank), ...patch } } }));

  const done = Object.values(rows).filter((r) => r.done).length;

  function tick(e: TrackerExercise, i: number, kind: "warmup" | "work", n: number) {
    const k = key(e.id, kind, n);
    const r = row(k);
    const prevNums = e.last[`${kind}${n}`]?.split(" × ");
    // Ticking an empty row copies last time's numbers, so a repeat set is one tap.
    const patch: Partial<Row> = { done: !r.done };
    if (!r.done && !r.weight && !r.reps && prevNums) {
      patch.weight = prevNums[0] === "BW" ? "" : prevNums[0];
      patch.reps = prevNums[1] === "–" ? "" : prevNums[1];
    }
    set(k, patch);
    // Rest after a working set, unless the next exercise is part of the same superset.
    const nextLinked = i + 1 < exercises.length && exercises[i + 1].linked_to_previous;
    if (!r.done && kind === "work" && e.rest_seconds > 0 && !nextLinked) setRest({ end: Date.now() + e.rest_seconds * 1000, total: e.rest_seconds });
  }

  function chooseVideo(k: string) {
    setError(null);
    const used = Object.entries(rows).filter(([key2, r]) => key2 !== k && (r.video || r.uploading)).length;
    if (used >= MAX_VIDEOS) {
      setError(`You can send up to ${MAX_VIDEOS} videos in one workout. Pick your most useful ones.`);
      return;
    }
    fileFor.current = k;
    fileInput.current?.click();
  }

  async function upload(file: File) {
    const k = fileFor.current;
    if (!k) return;
    const before = row(k).video;
    set(k, { uploading: "Getting it ready…" });
    let small: File;
    try {
      small = await shrinkVideo(file, (pct) => set(k, { uploading: `Shrinking ${pct}%` }));
    } catch (e) {
      set(k, { uploading: null });
      setError(e instanceof VideoTooLong ? `That clip is over ${MAX_VIDEO_SECONDS} seconds. Trim it to the one set in your Photos app and try again.` : "That video couldn't be read. Try another one.");
      return;
    }
    if (small.size > 100 * 1024 * 1024) {
      set(k, { uploading: null });
      setError("That video is too big to send. Trim it to the one set and try again.");
      return;
    }
    set(k, { uploading: "Uploading…" });
    const ext = (small.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await createClient().storage.from("set-videos").upload(path, small, { contentType: small.type || "video/mp4" });
    if (upErr) {
      set(k, { uploading: null });
      setError("The video didn't upload. Check your signal and try again.");
      return;
    }
    set(k, { uploading: null, video: path });
    // A replaced clip isn't needed any more.
    if (before) void createClient().storage.from("set-videos").remove([before]);
  }

  function finish() {
    setError(null);
    const sets = exercises.flatMap((e) =>
      (["warmup", "work"] as const).flatMap((kind) =>
        Array.from({ length: kind === "warmup" ? e.warmup_sets : e.work_sets }, (_, j) => {
          const r = row(key(e.id, kind, j + 1));
          const parts: IntensifierPart[] = r.parts.map((p) => ({ weight_kg: num(p.weight), reps: num(p.reps) === null ? null : Math.round(num(p.reps)!) }));
          const anyPart = parts.some((p) => p.weight_kg !== null || p.reps !== null);
          if (!r.done && !r.weight && !r.reps && !r.int && !anyPart && !r.video) return [];
          return [
            {
              workout_exercise_id: e.added ? null : e.id,
              added: !!e.added || (kind === "work" && j + 1 > (e.planned ?? e.work_sets)),
              exercise_name: e.name,
              set_kind: kind,
              set_number: j + 1,
              weight_kg: r.weight === "" ? null : Number(r.weight),
              reps: r.reps === "" ? null : Math.round(Number(r.reps)),
              intensifier_done: r.int || anyPart,
              intensifier_parts: anyPart ? parts : null,
              video_path: r.video,
            },
          ];
        }).flat(),
      ),
    );
    if (!sets.length) {
      setError("Tick off at least one set before you finish.");
      return;
    }
    const kept = draft;
    start(async () => {
      // Cleared first because a saved workout moves straight on to the next page. Put back if it didn't save.
      clearDraft(userId, workoutId);
      try {
        const res = await finishWorkout({ workoutId, startedAt: kept?.startedAt ?? openedAt.current, note: note.trim() || null, sets, warm: warmDone() });
        if (res?.error) {
          if (kept) putDraft(userId, kept);
          setError(res.error);
        }
      } catch (e) {
        if (kept) putDraft(userId, kept);
        // Next.js moves on to the next page by throwing; anything else is a real failure.
        if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) {
          clearDraft(userId, workoutId);
          throw e;
        }
        setError("Couldn't save your workout. Check your signal and try again. Everything you've logged is still here.");
      }
    });
  }

  const groupSizeFrom = (i: number) => {
    let n = 1;
    while (i + n < exercises.length && exercises[i + n].linked_to_previous) n++;
    return n;
  };
  const loggedText = (r: Row) => partsText(r.parts.map((p) => ({ weight_kg: num(p.weight), reps: num(p.reps) })));
  // On the last set of the plan; a set added after it is a plain set.
  const intOn = (e: TrackerExercise, n: number) => !!e.intensifier && n <= (e.planned ?? e.work_sets) && (e.intensifier_on === "all" || e.intensifier.type === "cluster" || n === (e.planned ?? e.work_sets));

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/app/train" className="small">
          ← All sessions
        </Link>
        {draft && hasProgress(draft) ? (
          clearing ? (
            <span className="row small" style={{ gap: 10 }}>
              <span className="muted">Clear everything logged?</span>
              <button className="linkbtn" onClick={() => { clearDraft(userId, workoutId); setClearing(false); }}>Yes, clear</button>
              <button className="linkbtn" onClick={() => setClearing(false)}>Keep</button>
            </span>
          ) : (
            <button className="linkbtn small muted" onClick={() => setClearing(true)}>Start again</button>
          )
        ) : null}
      </div>
      {draft && hasProgress(draft) && done < total ? (
        <p className="muted small" style={{ margin: 0 }}>Your sets save as you go, so you can pop to another page and come back.</p>
      ) : null}
      <div className="stack" style={{ gap: 8 }}>
        {action ? (
          <div className="title-row">
            <h1>{name}</h1>
            {action}
          </div>
        ) : (
          <h1>{name}</h1>
        )}
        <span className="muted small num">
          {done} of {total} sets done
        </span>
        <div className="steps" aria-hidden="true" data-tour="progress">
          <i className="on" style={{ flex: `0 0 ${total ? (done / total) * 100 : 0}%` }} />
        </div>
      </div>
      {notes ? <p className="alert">{notes}</p> : null}
      {holidayNote ? <p className="alert ok small">{holidayNote}</p> : null}
      {blockFor("warmup", blocks?.warm, rampNote)}

      {exercises.map((e, i) => {
        const linked = e.linked_to_previous || (i + 1 < exercises.length && exercises[i + 1].linked_to_previous);
        return (
          <section key={e.id} className={`card ex${e.linked_to_previous ? " linked" : ""}`} style={e.linked_to_previous ? { marginTop: -8, borderLeft: "2px solid var(--pink)" } : linked ? { borderLeft: "2px solid var(--pink)" } : undefined}>
            <div className="ex-head" data-tour="ex-head">
              <div>
                <span className="eyebrow">
                  {labels[i]}
                  {linked && !e.linked_to_previous ? ` · ${groupName(groupSizeFrom(i))}, no rest between` : ""}
                </span>
                <div className="nm">
                  <h2>{e.name}</h2>
                  <InfoButton exerciseId={e.exercise_id} name={e.name} />
                </div>
                {e.added ? <div className="muted small">Added today · just this session</div> : null}
                {e.swappedFrom ? (
                  <div className="st-swapped">
                    Holiday swap for <s>{e.swappedFrom}</s>
                  </div>
                ) : null}
                <div className="ex-meta" data-tour="ex-meta">
                  {e.work_sets} × {repsText(e)}
                  {effortText(e) ? ` @ ${effortText(e)}` : ""}
                  {e.tempo ? ` · tempo ${e.tempo}` : ""}
                  {e.rest_seconds ? ` · rest ${mmss(e.rest_seconds)}` : ""}
                </div>
                <MuscleChips main={e.main ?? []} also={e.also ?? []} max={3} />
              </div>
              {e.has_demo ? (
                <button className="mini pink" onClick={() => setDemoFor(e)} data-tour="demo">
                  ▶ Demo
                </button>
              ) : null}
            </div>
            {e.notes ? <p className="small" style={{ margin: 0 }}><b>{COACH_NAME}:</b> {e.notes}</p> : null}

            <div className="srow small muted" aria-hidden="true">
              <span className="n">Set</span>
              <span style={{ textAlign: "center" }}>kg</span>
              <span style={{ textAlign: "center" }}>Reps</span>
              <span />
            </div>
            {(["warmup", "work"] as const).map((kind) =>
              Array.from({ length: kind === "warmup" ? e.warmup_sets : e.work_sets }, (_, j) => {
                const n = j + 1;
                const k = key(e.id, kind, n);
                const r = row(k);
                const prev = e.last[`${kind}${n}`];
                const film = videos && kind === "work" && e.film_set === n;
                const hasInt = kind === "work" && intOn(e, n);
                // Own workouts: "+ Intensifier" (or Change) beside the last planned set.
                const canSet = ownIntensifiers && !e.added && kind === "work" && n === (e.planned ?? e.work_sets);
                const openSet = () => setIntEdit({ rowId: e.id, name: e.name, intensifier: e.intensifier, on: e.intensifier_on });
                return (
                  <div key={k} className="srow" data-tour="set">
                    <span className={`n${kind === "warmup" ? " w" : ""}`}>{kind === "warmup" ? `W${n}` : n}</span>
                    <input className="ctl num" inputMode="decimal" placeholder={prev?.split(" × ")[0] ?? "kg"} value={r.weight} onChange={(v) => set(k, { weight: v.target.value })} aria-label={`Set ${n} weight`} />
                    <input className="ctl num" inputMode="numeric" placeholder={prev?.split(" × ")[1] ?? "reps"} value={r.reps} onChange={(v) => set(k, { reps: v.target.value })} aria-label={`Set ${n} reps`} />
                    <button className="tick" data-tour="tick" aria-pressed={r.done} onClick={() => tick(e, i, kind, n)} aria-label={`Set ${n} done`}>
                      ✓
                    </button>
                    {prev ? <span className="prev">Last time {prev}</span> : kind === "warmup" && e.rampHints && RAMP_HINTS[j] ? <span className="prev">{RAMP_HINTS[j]}</span> : null}
                    {hasInt || film || canSet ? (
                      <div className="srow-extra">
                        {/* Intensifier sits beside its set and opens a side panel */}
                        {hasInt ? (
                          <button data-tour="int" className={`mini ${r.int ? "done" : "pink"}`} onClick={() => setPanel({ ex: e, set: n })}>
                            ⚡ {INTENSIFIERS[e.intensifier!.type].label}
                            {r.int ? " ✓" : ""}
                            {r.int && loggedText(r) ? <span className="num" style={{ fontWeight: 500 }}> · {loggedText(r)}</span> : null}
                          </button>
                        ) : null}
                        {canSet ? (
                          <button type="button" className="mini" onClick={openSet} disabled={intSaving}>
                            {e.intensifier ? "Change intensifier" : "+ Intensifier"}
                          </button>
                        ) : null}
                        {film ? (
                          <button data-tour="film" className={`mini ${r.video ? "done" : "pink"}`} onClick={() => chooseVideo(k)} disabled={!!r.uploading}>
                            {r.uploading ? r.uploading : r.video ? "Video added ✓" : `🎥 Film this set for ${COACH_NAME}`}
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              }),
            )}
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="mini" onClick={() => addSet(e)}>
                + Add a set
              </button>
              {e.work_sets > (e.added ? 1 : (e.planned ?? e.work_sets)) ? (
                <button type="button" className="mini" onClick={() => removeSet(e)}>
                  Remove last set
                </button>
              ) : null}
              {e.added ? (
                <button type="button" className="mini" onClick={() => removeExercise(e)}>
                  Remove exercise
                </button>
              ) : null}
            </div>
            {videos && !e.film_set && e.work_sets > 0 ? <SendVideo e={e} rows={rows} row={row} onPick={chooseVideo} /> : null}
          </section>
        );
      })}

      {extra}
      {library ? (
        adding ? (
          <div className="card stack" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <span className="eyebrow">Add an exercise</span>
              <button type="button" className="linkbtn small" onClick={() => setAdding(false)}>
                Close
              </button>
            </div>
            <ExerciseSearch library={library} busy={addBusy} canCreate onPick={(ex) => addExercise({ has_demo: false, cues: null, ...ex })} />
            <span className="muted small">It goes in with {SETS.sets} sets for today only. {videos ? `${COACH_NAME}'s programme stays as it is, and ${HE}'ll see it in your workout.` : "Your plan stays as it is."}</span>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            + Add an exercise
          </button>
        )
      ) : null}
      {blockFor("cooldown", blocks?.cool)}
      {blockFor("mobility", blocks?.mobility)}
      <section className="card">
        <label className="field">
          <span>
            {videos ? `Anything to tell ${COACH_NAME}?` : "Notes for next time"} <span className="hint">(optional)</span>
          </span>
          <textarea className="ctl" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Left knee felt a bit sore on the hack squat" />
        </label>
        {error ? <p className="alert error" role="alert">{error}</p> : null}
        <button className="btn primary block" data-tour="finish" onClick={finish} disabled={saving}>
          {saving ? "Saving…" : "Finish workout"}
        </button>
      </section>

      <input
        ref={fileInput}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />

      {rest ? (
        <div className="restbar" role="timer" aria-live="polite">
          <span className="muted small">Rest</span>
          <b className="num">{mmss(restLeft)}</b>
          <span className="row" style={{ gap: 6 }}>
            <button className="mini" onClick={() => setRest({ ...rest, end: rest.end + 30000 })}>+30 s</button>
            <button className="mini pink" onClick={() => setRest(null)}>Skip</button>
          </span>
        </div>
      ) : null}

      {demoFor ? <DemoPlayer exerciseId={demoFor.exercise_id} name={demoFor.name} cues={demoFor.cues} onClose={() => setDemoFor(null)} /> : null}

      {intEdit ? (
        <IntensifierPanel
          exerciseName={intEdit.name}
          intensifier={intEdit.intensifier}
          on={intEdit.on}
          onChange={(p) => setIntEdit((cur) => (cur ? { ...cur, ...(p.intensifier !== undefined ? { intensifier: p.intensifier } : {}), ...(p.intensifier_on ? { on: p.intensifier_on } : {}) } : cur))}
          onClose={saveIntensifier}
          seesLabel="You'll see"
        />
      ) : null}
      {panel && panel.ex.intensifier ? createPortal(
        <IntensifierSheet
          ex={panel.ex}
          set={panel.set}
          row={row(key(panel.ex.id, "work", panel.set))}
          onSave={(patch) => {
            set(key(panel.ex.id, "work", panel.set), patch);
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />,
        document.body,
      ) : null}
    </>
  );
}

/**
 * The intensifier sheet. On a phone it rises from the bottom and only takes the room it needs,
 * so the workout stays in view behind it. Clients log the weight and reps of each drop,
 * mini-set or cluster, with last time's numbers alongside.
 */
function IntensifierSheet({ ex, set: n, row: r, onSave, onClose }: { ex: TrackerExercise; set: number; row: Row; onSave: (patch: Partial<Row>) => void; onClose: () => void }) {
  const int = ex.intensifier!;
  const spec = intensifierParts(int);
  const last = ex.lastParts[`work${n}`] ?? [];
  const lastMain = ex.last[`work${n}`]?.split(" × ");
  const [parts, setParts] = useState<Part[]>(() => spec.map((_, j) => r.parts[j] ?? { weight: "", reps: "" }));
  const [showHow, setShowHow] = useState(false);
  const mainKg = num(r.weight) ?? (lastMain && lastMain[0] !== "BW" ? num(lastMain[0]) : null);

  // A sensible starting weight for each part: drops come off the one before, the rest stay at the set weight.
  const suggest = (j: number): string => {
    if (!spec[j].weight) return "";
    if (last[j]?.weight_kg != null) return String(last[j].weight_kg);
    if (mainKg == null) return "kg";
    if (int.type === "drop") return String(dropKg(j));
    return String(mainKg);
  };
  const dropKg = (j: number): number => {
    const base = j === 0 ? mainKg! : num(parts[j - 1].weight) ?? dropKg(j - 1);
    return half(base * (1 - (int.type === "drop" ? int.pct : 0) / 100));
  };
  // Reps typed but no weight: keep the suggested weight, as the set row does with last time's numbers.
  const withWeights = () => parts.map((p, j) => (p.reps && !p.weight && spec[j].weight && num(suggest(j)) !== null ? { ...p, weight: suggest(j) } : p));
  const edit = (j: number, patch: Partial<Part>) => setParts((cur) => cur.map((p, i) => (i === j ? { ...p, ...patch } : p)));
  const filled = parts.some((p) => p.weight || p.reps);
  // Closing keeps anything typed, so a stray tap outside the sheet doesn't lose numbers.
  const close = () => (filled ? onSave({ parts }) : onClose());

  return (
    <>
      <div className="scrim" onClick={close} />
      <aside className="panel sheet" role="dialog" aria-label={INTENSIFIERS[int.type].label}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="panel-head">
          <div>
            <span className="eyebrow">
              Set {n} · {ex.name}
            </span>
            <h2>{INTENSIFIERS[int.type].label}</h2>
          </div>
          <button className="iconbtn" onClick={close} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {intensifierText(int, ex.intensifier_on)}.{" "}
          <button type="button" className="linkbtn" onClick={() => setShowHow((v) => !v)} aria-expanded={showHow}>
            {showHow ? "Hide how" : "How to do it"}
          </button>
        </p>
        {showHow ? (
          <ol className="small" style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 4 }}>
            {intensifierSteps(int).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        ) : null}

        <div className="int-log">
          <div className="int-row int-main small">
            <span>Main set</span>
            <span className="num">{r.weight || r.reps ? `${r.weight || "BW"} kg × ${r.reps || "–"}` : "Log it on the set row"}</span>
          </div>
          <div className="int-row small muted" aria-hidden="true">
            <span />
            <span style={{ textAlign: "center" }}>kg</span>
            <span style={{ textAlign: "center" }}>Reps</span>
          </div>
          {spec.map((p, j) => {
            const prev = last[j];
            return (
              <div key={p.label} className="int-row">
                <span className="int-label">{p.label}</span>
                {p.weight ? (
                  <input className="ctl num" inputMode="decimal" placeholder={suggest(j)} value={parts[j].weight} onChange={(v) => edit(j, { weight: v.target.value })} aria-label={`${p.label} weight`} />
                ) : (
                  <span className="muted small" style={{ textAlign: "center" }}>
                    same
                  </span>
                )}
                <input className="ctl num" inputMode="numeric" placeholder={prev?.reps != null ? String(prev.reps) : "reps"} value={parts[j].reps} onChange={(v) => edit(j, { reps: v.target.value })} aria-label={`${p.label} reps`} />
                {prev && (prev.weight_kg != null || prev.reps != null) ? (
                  <span className="prev">Last time {prev.weight_kg != null ? `${prev.weight_kg} × ${prev.reps ?? "–"}` : `${prev.reps} reps`}</span>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="row" style={{ gap: 8 }}>
          {r.int ? (
            <button className="btn" style={{ flex: 1 }} onClick={() => onSave({ int: false, parts: spec.map(() => ({ weight: "", reps: "" })) })}>
              Not done
            </button>
          ) : null}
          <button className="btn primary" style={{ flex: 2 }} onClick={() => onSave({ int: true, parts: withWeights() })}>
            {filled ? "Save" : "Done it"}
          </button>
        </div>
      </aside>
    </>
  );
}

/**
 * "Send Adam a video" for any exercise. The clip goes on the last working set the client ticked
 * (or the last working set if none are ticked yet), so Adam sees it beside that set.
 */
function SendVideo({ e, rows, row, onPick }: { e: TrackerExercise; rows: Record<string, Row>; row: (k: string) => Row; onPick: (k: string) => void }) {
  const sets = Array.from({ length: e.work_sets }, (_, j) => j + 1);
  const withVideo = sets.filter((n) => row(key(e.id, "work", n)).video || row(key(e.id, "work", n)).uploading);
  const ticked = sets.filter((n) => rows[key(e.id, "work", n)]?.done);
  const target = withVideo.length ? null : ticked.length ? ticked[ticked.length - 1] : e.work_sets;
  return (
    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      {withVideo.map((n) => {
        const r = row(key(e.id, "work", n));
        return (
          <button key={n} className={`mini ${r.video ? "done" : ""}`} onClick={() => onPick(key(e.id, "work", n))} disabled={!!r.uploading}>
            {r.uploading ? r.uploading : `🎥 Set ${n} video added ✓`}
          </button>
        );
      })}
      {target ? (
        <button className="mini" onClick={() => onPick(key(e.id, "work", target))}>
          🎥 Send {COACH_NAME} a video{ticked.length ? ` of set ${target}` : ""}
        </button>
      ) : null}
    </div>
  );
}

/** An exercise added today, in the shape the tracker uses. */
function addedExercise(a: AddedExercise, more: number): TrackerExercise {
  const abs = isAbs(a);
  return {
    id: `add-${a.uid}`,
    exercise_id: a.exercise_id,
    name: a.name,
    muscle: a.muscle,
    has_demo: a.has_demo,
    cues: a.cues,
    last: a.last ?? {},
    lastParts: {},
    added: true,
    planned: 0,
    linked_to_previous: false,
    warmup_sets: 0,
    work_sets: Math.max(1, SETS.sets + more),
    reps_type: "range",
    reps_min: abs ? 12 : SETS.repsMin,
    reps_max: abs ? 15 : SETS.repsMax,
    tempo: null,
    effort_type: "RIR",
    effort_value: "1-2",
    rest_seconds: abs ? 60 : SETS.rest,
    intensifier: null,
    intensifier_on: "last",
    film_set: null,
    notes: null,
  };
}
