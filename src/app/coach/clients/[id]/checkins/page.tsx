import Link from "next/link";
import { SendAnswers } from "@/components/forms/SendAnswers";
import { SEND_COLS, signFormPhotos } from "@/lib/forms-server";
import type { SendRow } from "@/lib/forms";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { PhotoCompare, type Photo } from "@/components/PhotoCompare";
import { markCheckinSeen, saveClientSettings } from "@/app/actions/checkins";
import { GENERAL, MEASUREMENTS, MODULES, SCALE_MAX, WEEKDAY_NAMES, flagsFor, posesFor, suggestModule, type ModuleKey, type Question } from "@/lib/checkins";
import { ReplyForm } from "./ReplyForm";
import { ReplyClips, replyClipsOf } from "@/components/ReplyClips";
import { clipsForCheckin } from "@/lib/set-videos-server";
import { SaveButton } from "@/components/SaveButton";
import { addDays } from "@/lib/nutrition";
import { countedMinutes } from "@/lib/cardio";
import { withCoach } from "@/lib/brand";
import { loadDailyWeek } from "@/lib/daily-checkin-server";
import { DAILY_SCORES, dailyDate } from "@/lib/daily-checkin";

type Answers = Record<string, string | number>;

function Trend({ points }: { points: { d: string; w: number }[] }) {
  if (points.length < 2) return null;
  const ws = points.map((p) => p.w);
  const min = Math.min(...ws),
    max = Math.max(...ws),
    span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * 300, 70 - ((p.w - min) / span) * 60]);
  return (
    <svg viewBox="0 0 300 80" className="trend" role="img" aria-label={`Weight from ${ws[0]} to ${ws[ws.length - 1]} kg`}>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--pink)" strokeWidth="2.5" strokeLinejoin="round" />
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill="var(--pink-hi)" />
      ))}
    </svg>
  );
}

function delta(now: number | undefined, before: number | undefined, unit = "") {
  if (typeof now !== "number" || typeof before !== "number") return null;
  const d = Math.round((now - before) * 10) / 10;
  if (!d) return <span className="muted small"> (same)</span>;
  return <span className="muted small"> ({d > 0 ? "+" : ""}{d}{unit})</span>;
}

function AnswerRows({ qs, now, before }: { qs: readonly Question[]; now: Answers; before: Answers | null }) {
  return (
    <dl className="facts">
      {qs.map((q) =>
        now[q.key] === undefined || now[q.key] === "" ? null : (
          <div key={q.key} style={{ display: "contents" }}>
            <dt>{withCoach(q.label, "you")}</dt>
            <dd style={{ whiteSpace: "pre-wrap" }}>
              {q.kind === "scale" ? `${now[q.key]}/${SCALE_MAX}` : q.kind === "number" ? `${Number(now[q.key]).toLocaleString("en-GB")}${"unit" in q && q.unit ? ` ${q.unit.split(",")[0]}` : ""}` : String(now[q.key])}
              {q.kind === "scale" || q.kind === "number" ? delta(now[q.key] as number, before?.[q.key] as number | undefined) : null}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export default async function ClientCheckins({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name, time_zone").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";
  const tz = c.time_zone || "Europe/London";

  const [{ data: settings }, { data: intake }, { data: list }, { data: photoRows }] = await Promise.all([
    supabase.from("client_settings").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("client_intake").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("checkins").select("*").eq("client_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("progress_photos").select("id, pose, taken_on, path, checkin_id").eq("client_id", id).order("taken_on", { ascending: false }).limit(300),
  ]);
  const checkins = list ?? [];
  const idx = Math.max(0, checkins.findIndex((x) => x.id === sp.c));
  const cur = checkins[idx];
  const prev = checkins[idx + 1] ?? null;

  const module: ModuleKey = (settings?.checkin_module as ModuleKey) ?? suggestModule(intake?.goal ?? null, !!intake?.competes, intake?.division ?? null, intake?.comp_phase ?? null);
  const poses = posesFor(settings?.poses, !!intake?.competes, intake?.division ?? null, intake?.federation ?? null);

  const sign = async (bucket: string, paths: string[]) => {
    const out: Record<string, string> = {};
    if (!paths.length) return out;
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    data?.forEach((d) => d.path && d.signedUrl && (out[d.path] = d.signedUrl));
    return out;
  };
  const [photoUrls, videoUrls] = await Promise.all([
    sign("progress-photos", (photoRows ?? []).map((p) => p.path)),
    sign("checkin-replies", [...(cur?.reply_video_path ? [cur.reply_video_path as string] : []), ...replyClipsOf(cur).map((x) => x.path)]),
  ]);
  const photos: Photo[] = (photoRows ?? []).filter((p) => photoUrls[p.path]).map((p) => ({ id: p.id, pose: p.pose, taken_on: p.taken_on, url: photoUrls[p.path] }));
  const curPhotos = (photoRows ?? []).filter((p) => cur && p.checkin_id === cur.id && photoUrls[p.path]);
  const weights = checkins
    .filter((x) => x.weight_kg != null)
    .slice(0, 12)
    .reverse()
    .map((x) => ({ d: x.created_at as string, w: Number(x.weight_kg) }));
  const fmt = (d: string) => new Date(d).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz });
  // Cardio and steps logged in the 7 days up to this check-in.
  const ciDate = cur ? new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(cur.created_at)) : null;
  const [{ data: cPlan }, { data: cLogs }, { data: cSteps }, daily] = ciDate
    ? await Promise.all([
        supabase.from("cardio_plans").select("weekly_minutes, daily_steps, extra_counts").eq("client_id", id).maybeSingle(),
        supabase.from("cardio_logs").select("minutes, session_id, class_type").eq("client_id", id).gte("log_date", addDays(ciDate, -6)).lte("log_date", ciDate),
        supabase.from("step_logs").select("steps").eq("client_id", id).gte("log_date", addDays(ciDate, -6)).lte("log_date", ciDate),
        // Daily mini check-ins gathered into this one (0094).
        loadDailyWeek(supabase, id, { after: (prev?.created_at as string | undefined) ?? null, upTo: cur!.created_at as string, upToDate: ciDate }),
      ])
    : [{ data: null }, { data: null }, { data: null }, null];
  const cardioMins = countedMinutes(cLogs ?? [], cPlan?.extra_counts ?? true);
  const stepAvg = cSteps?.length ? Math.round(cSteps.reduce((a, x) => a + x.steps, 0) / cSteps.length) : null;
  const curMod = (cur?.module as ModuleKey | undefined) ?? module;
  const flags = cur ? flagsFor((cur.answers ?? {}) as Answers, (cur.module_answers ?? {}) as Answers, (cur.cycle as { period?: string | null } | null) ?? null) : [];
  const customAnswers = ((cur as { custom_answers?: { q: string; a: string }[] } | undefined)?.custom_answers ?? []).filter((x) => x.a);
  const customQs: string[] = (settings as { custom_questions?: string[] } | null)?.custom_questions ?? [];
  // The coach's own forms answered with this check-in (0088).
  const formSends = cur ? (((await supabase.from("form_sends").select(SEND_COLS).eq("checkin_id", cur.id)).data ?? []) as SendRow[]) : [];
  // Their form videos since the last check-in, to draw on in the reply. Needs 0097 to save, so hidden until it's run.
  const canDraw = !!cur && !cur.replied_at && "reply_clips" in cur;
  const formClips = canDraw
    ? await clipsForCheckin(supabase, id, { checkinAt: cur.created_at, after: prev?.created_at ?? null, before: idx > 0 ? checkins[idx - 1].created_at : null }, tz)
    : [];
  const formPhotos = formSends.length ? await signFormPhotos(supabase, formSends) : {};

  return (
    <>
      <Link href="/coach/checkins" className="small">
        ← All check-ins
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="checkins" self={self} />

      {!cur ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No check-ins yet. {first} can check in any day from the Check-in tab.
          </p>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="bx-head">
              <div>
                <span className="eyebrow">{MODULES[curMod]?.label ?? "Check-in"}</span>
                <h2>{fmt(cur.created_at)}</h2>
                <span className="muted small">({first}&apos;s time)</span>
              </div>
              {cur.coach_seen_at ? (
                <span className="chip">Seen</span>
              ) : (
                <form action={markCheckinSeen}>
                  <input type="hidden" name="id" value={cur.id} />
                  <button className="mini pink">Mark as seen</button>
                </form>
              )}
            </div>
            {cur.weight_kg != null ? (
              <p style={{ margin: 0 }}>
                <b className="num" style={{ fontSize: 28 }}>
                  {Number(cur.weight_kg)} kg
                </b>
                {delta(Number(cur.weight_kg), prev?.weight_kg != null ? Number(prev.weight_kg) : undefined, " kg")}
              </p>
            ) : null}
            {flags.length ? (
              <div className="flags">
                {flags.map((f) => (
                  <div key={f.label} className="flag">
                    <span aria-hidden>⚑</span>
                    <span>
                      <b>{f.label}.</b> {f.detail}
                    </span>
                  </div>
                ))}
                <span className="muted small">Flags are prompts for a conversation, not a diagnosis.</span>
              </div>
            ) : null}
            <Trend points={weights} />
            <AnswerRows qs={GENERAL} now={cur.answers as Answers} before={(prev?.answers as Answers) ?? null} />
          </div>

          {daily?.days ? (
            <div className="card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                <h2>Daily check-ins</h2>
                <span className="small muted">
                  {daily.days} day{daily.days === 1 ? "" : "s"}
                </span>
              </div>
              <dl className="facts">
                {DAILY_SCORES.filter((x) => daily.exact[x.key] != null).map((x) => (
                  <div key={x.key} style={{ display: "contents" }}>
                    <dt>{x.short}</dt>
                    <dd className="num">
                      {daily.exact[x.key]} average
                      <span className="muted small"> ({daily.rows.map((r) => r.scores[x.key] ?? "–").join(", ")})</span>
                    </dd>
                  </div>
                ))}
              </dl>
              {daily.notes.map((n) => (
                <p key={n.date} className="small" style={{ margin: 0 }}>
                  <b>{dailyDate(n.date)}</b> “{n.note}”
                </p>
              ))}
              <span className="muted small">{first}&apos;s scores above started at these averages and could be changed before sending.</span>
            </div>
          ) : null}

          {MODULES[curMod]?.questions.length && Object.keys(cur.module_answers ?? {}).length ? (
            <div className="card">
              <h2>{MODULES[curMod].label}</h2>
              <AnswerRows qs={MODULES[curMod].questions} now={cur.module_answers as Answers} before={prev?.module === cur.module ? ((prev?.module_answers as Answers) ?? null) : null} />
            </div>
          ) : null}

          {cLogs?.length || cPlan?.weekly_minutes || stepAvg != null ? (
            <div className="card">
              <h2>Cardio that week</h2>
              <p style={{ margin: 0 }}>
                <b>{cardioMins}</b>
                {cPlan?.weekly_minutes ? ` of ${cPlan.weekly_minutes}` : ""} min logged in the 7 days to this check-in
                {stepAvg != null ? `, ${stepAvg.toLocaleString("en-GB")} steps a day on average${cPlan?.daily_steps ? ` (target ${cPlan.daily_steps.toLocaleString("en-GB")})` : ""}` : ""}.{" "}
                <Link href={`/coach/clients/${c.id}/cardio`}>Cardio ›</Link>
              </p>
            </div>
          ) : null}

          {customAnswers.length ? (
            <div className="card">
              <h2>Your questions</h2>
              <dl className="facts">
                {customAnswers.map((x, i) => (
                  <div key={i} style={{ display: "contents" }}>
                    <dt>{x.q}</dt>
                    <dd style={{ whiteSpace: "pre-wrap" }}>{x.a}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          {formSends.map((fs) => (
            <div key={fs.id} className="card">
              <h2>{fs.title}</h2>
              <SendAnswers send={fs} photos={formPhotos} />
            </div>
          ))}

          {cur.measurements ? (
            <div className="card">
              <h2>Measurements</h2>
              <dl className="facts">
                {MEASUREMENTS.filter((m) => (cur.measurements as Answers)[m.key] != null).map((m) => (
                  <div key={m.key} style={{ display: "contents" }}>
                    <dt>{m.label}</dt>
                    <dd>
                      {(cur.measurements as Answers)[m.key]} cm
                      {delta((cur.measurements as Answers)[m.key] as number, (prev?.measurements as Answers | null)?.[m.key] as number | undefined, " cm")}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          {cur.cycle ? (
            <div className="card">
              <h2>Cycle</h2>
              <p style={{ margin: 0 }}>
                {(cur.cycle as { phase: string }).phase}
                {(cur.cycle as { day: number | null }).day ? `, day ${(cur.cycle as { day: number }).day}` : ""}
              </p>
              {(cur.cycle as { period?: string | null }).period ? (
                <p className="small" style={{ margin: 0 }}>
                  Changes to period: {(cur.cycle as { period: string }).period}
                </p>
              ) : null}
              {(cur.cycle as { note: string | null }).note ? <p className="muted small" style={{ margin: 0 }}>{(cur.cycle as { note: string }).note}</p> : null}
            </div>
          ) : null}

          {curPhotos.length ? (
            <div className="card">
              <h2>Photos with this check-in</h2>
              <div className="posegrid">
                {curPhotos.map((p) => (
                  <a key={p.id} className="posebox has" href={photoUrls[p.path]} target="_blank" rel="noopener">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoUrls[p.path]} alt={p.pose} />
                    <small>{p.pose}</small>
                  </a>
                ))}
              </div>
            </div>
          ) : null}

          <div className="card">
            <h2>Reply</h2>
            {cur.replied_at ? (
              <>
                {cur.reply_video_path && videoUrls[cur.reply_video_path] ? <video className="replyvid" src={videoUrls[cur.reply_video_path]} controls playsInline preload="metadata" /> : null}
                <ReplyClips clips={replyClipsOf(cur)} urls={videoUrls} />
                {cur.coach_reply ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{cur.coach_reply}</p> : null}
                <span className="muted small">Sent {fmt(cur.replied_at)}</span>
              </>
            ) : (
              <ReplyForm checkinId={cur.id} clientId={c.id} clientFirst={first} formClips={formClips} />
            )}
          </div>
        </>
      )}

      {photos.length ? (
        <div className="card">
          <h2>Compare photos</h2>
          <PhotoCompare photos={photos} poses={poses} />
        </div>
      ) : null}

      {checkins.length > 1 ? (
        <div className="card">
          <h2>Earlier check-ins</h2>
          {checkins.map((x) => (
            <Link key={x.id} href={`/coach/clients/${c.id}/checkins?c=${x.id}`} className="convo" aria-current={x.id === cur?.id ? "page" : undefined}>
              <span>
                <b>{fmt(x.created_at)}</b>
                <small className="muted">{x.weight_kg != null ? `${Number(x.weight_kg)} kg` : "No weight"}</small>
              </span>
              {x.replied_at ? <span className="chip">Replied</span> : x.coach_seen_at ? <span className="chip">Seen</span> : <span className="chip pink">New</span>}
            </Link>
          ))}
        </div>
      ) : null}

      <div className="card">
        <h2>Check-in settings for {first}</h2>
        <form action={saveClientSettings} className="stack" style={{ gap: 12 }}>
          <input type="hidden" name="client_id" value={c.id} />
          <label className="field">
            <span>Goal module</span>
            <select name="checkin_module" className="ctl" defaultValue={module}>
              {(Object.keys(MODULES) as ModuleKey[]).map((k) => (
                <option key={k} value={k}>
                  {MODULES[k].label}: {MODULES[k].sub}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Suggested check-in day</span>
            <select name="checkin_day" className="ctl" defaultValue={settings?.checkin_day ?? ""}>
              <option value="">Any day</option>
              {WEEKDAY_NAMES.map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          {"checkin_nudge" in (settings ?? {}) ? (
            <label className="check">
              <input type="hidden" name="has_nudge" value="1" />
              <input type="checkbox" name="checkin_nudge" defaultChecked={settings?.checkin_nudge !== false} />
              Check-in nudge on their check-in day (set it up in Messages, Scheduled)
            </label>
          ) : null}
          <label className="field">
            <span>
              Your own questions for {first}, one per line <span className="hint">(added after the goal module)</span>
            </span>
            <textarea name="custom_questions" className="ctl" rows={Math.min(8, customQs.length + 2)} defaultValue={customQs.join("\n")} placeholder="How did the new glute session feel?" />
            <span className="muted small">
              Need scores, ticks or photos? Build a form in <Link href="/coach/forms">Forms</Link> and add it to their check-in.
            </span>
          </label>
          <label className="check">
            <input type="checkbox" name="measurements" defaultChecked={!!settings?.measurements} />
            Ask for body measurements (waist, hips, chest, thigh, arm)
          </label>
          <label className="field">
            <span>
              Photo poses, one per line{" "}
              <span className="hint">
                ({intake?.competes && intake?.division ? `${intake.federation ?? ""} ${intake.division}`.trim() : "not competing"}; the standard list follows their federation and class)
              </span>
            </span>
            <textarea name="poses" className="ctl" rows={Math.min(12, poses.length + 1)} defaultValue={poses.join("\n")} />
          </label>
          {settings?.poses ? (
            <label className="check small">
              <input type="checkbox" name="use_template" />
              Go back to the standard list for {intake?.competes && intake?.division ? `${intake.federation ?? ""} ${intake.division}`.trim() : "their goal"}
            </label>
          ) : null}
          {intake?.sex === "female" ? (
            <span className="muted small">
              Cycle questions: {intake.cycle_tracking ? `on (${first} opted in at sign-up)` : `off (${first} didn't opt in)`}.
            </span>
          ) : null}
          <SaveButton />
        </form>
      </div>
    </>
  );
}
