import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { addDays, todayIn } from "@/lib/nutrition";
import { daysUntil, shortDate } from "@/lib/peak";
import { weekOf } from "@/lib/cardio";
import { loadStarterTasks, deleteRecovery } from "@/app/actions/stage";
import { nextHoliday, recoveryPlan, stageBasics } from "@/lib/stage-server";
import { HOLIDAY_FOOD, HOLIDAY_TRAIN, PERIOD_LABEL, fmtShort, practicePoses, recoveryWeek, sortTasks, weeksOut, type PeriodAnswer, type PoseMark, type PrepTask } from "@/lib/stage";
import { PrepChecklist } from "@/app/app/prep/PrepChecklist";
import { PosingSettingsForm, PoseReview, RecoveryEditor, ShowDateForm } from "./StageForms";

export default async function StagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name, time_zone").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";
  const today = todayIn(c.time_zone);
  const eightWeeksAgo = weekOf(addDays(today, -49)).start;

  const [{ intake, settings, competes, showDate }, { holiday, away }, recovery, { data: taskRows }, { data: rounds }, { data: logs }, { data: checks }, { data: peak }] = await Promise.all([
    stageBasics(supabase, id),
    nextHoliday(supabase, id, today),
    recoveryPlan(supabase, id),
    supabase.from("prep_tasks").select("*").eq("client_id", id),
    supabase.from("posing_rounds").select("*").eq("client_id", id).order("created_at", { ascending: false }).limit(6),
    supabase.from("posing_logs").select("log_date, minutes").eq("client_id", id).gte("log_date", eightWeeksAgo),
    supabase.from("recovery_checks").select("*").eq("client_id", id).order("week_start", { ascending: false }).limit(8),
    supabase.from("peak_weeks").select("show_date").eq("client_id", id).order("show_date", { ascending: false }).limit(1).maybeSingle(),
  ]);

  // Signed links for the posing videos (client's round and Adam's reply).
  const list = rounds ?? [];
  const sign = async (bucket: string, paths: string[]) => {
    const out: Record<string, string> = {};
    if (!paths.length) return out;
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    data?.forEach((d) => d.path && d.signedUrl && (out[d.path] = d.signedUrl));
    return out;
  };
  const [vids, replies] = await Promise.all([
    sign("set-videos", list.map((r) => r.video_path as string)),
    sign("checkin-replies", list.map((r) => r.reply_video_path as string | null).filter((p): p is string => !!p)),
  ]);

  const poses = practicePoses(settings?.poses as string[] | null, intake?.division ?? null, intake?.federation ?? null);
  const tasks = sortTasks((taskRows ?? []) as PrepTask[]);
  const out = showDate ? weeksOut(showDate, today) : null;
  const days = showDate ? daysUntil(showDate, today) : null;
  const weeks = Array.from({ length: 8 }, (_, i) => weekOf(addDays(today, -7 * (7 - i))).start);
  const perWeek = weeks.map((w) => (logs ?? []).filter((l) => l.log_date >= w && l.log_date <= addDays(w, 6)).reduce((a, l) => a + Number(l.minutes), 0));
  const target = settings?.posing_sessions && settings?.posing_minutes ? (settings.posing_sessions as number) * (settings.posing_minutes as number) : null;
  const maxMins = Math.max(30, target ?? 0, ...perWeek);
  const recStart = recovery?.start_date ?? addDays(peak?.show_date ?? showDate ?? today, 1);
  const recWeek = recovery ? recoveryWeek(recovery, today) : null;
  const { data: plan } = await supabase.from("nutrition_plans").select("id").eq("client_id", id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { data: dt } = plan ? await supabase.from("day_types").select("kcal").eq("plan_id", plan.id).order("position").limit(1).maybeSingle() : { data: null };

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="stage" self={self} />

      {away && holiday ? (
        <p className="alert small" style={{ margin: 0 }}>
          On holiday until {fmtShort(holiday.ends_on)}: {HOLIDAY_TRAIN[holiday.train].label.toLowerCase()}, food {HOLIDAY_FOOD[holiday.food].label.toLowerCase()}. Check-ins paused.
        </p>
      ) : holiday ? (
        <p className="muted small" style={{ margin: 0 }}>
          Holiday booked {fmtShort(holiday.starts_on)} to {fmtShort(holiday.ends_on)} ({HOLIDAY_TRAIN[holiday.train].label.toLowerCase()}, {HOLIDAY_FOOD[holiday.food].label.toLowerCase()}).
        </p>
      ) : null}

      <section className="card">
        <span className="eyebrow">Show{intake?.division ? ` · ${[intake.federation, intake.division].filter(Boolean).join(" ")}` : ""}</span>
        <h2>{days == null ? "No show date yet" : days > 0 ? `${days >= 14 ? `${out} weeks` : `${days} days`} out` : days === 0 ? "Show day" : `Show was ${shortDate(showDate!)}`}</h2>
        {!competes ? <p className="muted small" style={{ margin: 0 }}>{first} didn&apos;t say they compete at sign-up, so posing and My prep are hidden in their app. Pick a class below to switch them on.</p> : null}
        <ShowDateForm clientId={c.id} value={(settings?.show_date as string | null) ?? null} fromSignUp={intake?.competes ? (intake.goal_date ?? null) : null} federation={intake?.federation ?? null} division={intake?.division ?? null} phase={(intake?.comp_phase as string | null) ?? null} />
      </section>

      <section className="card">
        <span className="eyebrow">Posing practice</span>
        <h2>Weekly target</h2>
        <PosingSettingsForm clientId={c.id} sessions={(settings?.posing_sessions as number | null) ?? null} minutes={(settings?.posing_minutes as number | null) ?? null} hold={(settings?.posing_hold_s as number | null) ?? 20} />
        <div className="st-bars" aria-label="Posing minutes each week">
          {perWeek.map((m, i) => (
            <span key={i} className={i === 7 ? "today" : ""}>
              <i>
                <em style={{ height: `${Math.min(100, (m / maxMins) * 100)}%` }} />
              </i>
              {m}
            </span>
          ))}
        </div>
        <span className="muted small">Minutes logged, last 8 weeks{target ? `. Target ${target} a week.` : "."} Poses come from their check-in photo list.</span>
      </section>

      {list.map((r) => (
        <section key={r.id} className={`card${r.replied_at ? "" : " home-hot"}`}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="eyebrow">Posing round · {new Date(r.created_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
            {r.replied_at ? <span className="chip">Replied</span> : <span className="chip pink">To review</span>}
          </div>
          {vids[r.video_path] ? <video className="replyvid" src={vids[r.video_path]} controls playsInline preload="metadata" /> : <span className="muted small">Video not available.</span>}
          {r.client_note ? <p className="small" style={{ margin: 0 }}><b>{first}:</b> {r.client_note}</p> : null}
          {r.replied_at ? (
            <details className="ci">
              <summary>
                <span className="small">Your reply{r.reply_video_path ? " (with video)" : ""} · edit</span>
              </summary>
              {r.reply_video_path && replies[r.reply_video_path] ? <video className="replyvid" src={replies[r.reply_video_path]} controls playsInline preload="metadata" /> : null}
              <PoseReview id={r.id} clientId={c.id} first={first} poses={poses} initial={(r.feedback ?? {}) as Record<string, PoseMark>} note={r.coach_note} />
            </details>
          ) : (
            <PoseReview id={r.id} clientId={c.id} first={first} poses={poses} initial={{}} note={null} />
          )}
        </section>
      ))}

      {tasks.length ? (
        <PrepChecklist clientId={c.id} tasks={tasks} weeksOut={out} coach />
      ) : (
        <section className="card">
          <span className="eyebrow">Show checklist</span>
          <p className="muted small" style={{ margin: 0 }}>
            {competes ? `${first} gets the starter list for their class the first time they open My prep.` : "No checklist yet."}
          </p>
          <form action={loadStarterTasks}>
            <input type="hidden" name="client_id" value={c.id} />
            <button className="btn">Add the starter list now</button>
          </form>
        </section>
      )}

      <section className="card">
        <span className="eyebrow">Recovery after the show{recWeek ? ` · week ${recWeek} of ${recovery!.weeks}` : ""}</span>
        <h2>{recovery ? (recovery.is_live ? "Live" : "Hidden from them") : "Weekly calories after the show"}</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Their Food page still uses their nutrition plan, so update that as you step up.
        </p>
        <RecoveryEditor clientId={c.id} plan={recovery} defaultStart={recStart} defaultKcal={(dt?.kcal as number | null) ?? null} />
        {recovery ? (
          <form action={deleteRecovery}>
            <input type="hidden" name="client_id" value={c.id} />
            <button className="link small" style={{ color: "var(--muted)" }}>
              Delete recovery plan
            </button>
          </form>
        ) : null}
        {checks?.length ? (
          <div className="tbl-wrap">
            <table className="table small">
              <thead>
                <tr>
                  <th>Week of</th>
                  <th>Hunger</th>
                  <th>Energy</th>
                  <th>Mood</th>
                  <th>Sleep</th>
                  <th>Period back</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((k) => (
                  <tr key={k.week_start}>
                    <td>{fmtShort(k.week_start)}</td>
                    <td>{k.hunger}</td>
                    <td>{k.energy}</td>
                    <td>{k.mood}</td>
                    <td>{k.sleep}</td>
                    <td>{k.period ? PERIOD_LABEL[k.period as PeriodAnswer] : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
}
