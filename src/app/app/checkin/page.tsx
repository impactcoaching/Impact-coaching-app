import Link from "next/link";
import { PlayNote } from "@/components/PlayNote";
import { requireClientView } from "@/lib/auth";
import { GENERAL, MODULES, minutesFor, posesFor, WEEKDAY_NAMES } from "@/lib/checkins";
import { hasConsent, moduleFor } from "@/lib/checkins-server";
import { CheckinForm } from "./CheckinForm";
import { addDays, todayIn } from "@/lib/nutrition";
import { average } from "@/lib/home";
import { nextHoliday } from "@/lib/stage-server";
import { fmtShort } from "@/lib/stage";
import { SelfGuidedReview, type ReviewView } from "@/components/SelfGuidedReview";
import { takeBreak } from "@/app/actions/self-guided";
import { nextCheckinOn } from "@/lib/self-guided";
import { PlanCheck } from "@/components/PlanCheck";
import { loadPlanCheck } from "@/lib/plan-feedback-server";
import { ReplyClips, replyClipsOf } from "@/components/ReplyClips";
import { getBrand } from "@/lib/brand-server";
import { checkinFormsFor } from "@/lib/forms-server";
import { loadDailyWeek } from "@/lib/daily-checkin-server";

export default async function CheckinPage({ searchParams }: { searchParams: Promise<{ break?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const sp = await searchParams;
  const selfGuided = profile.status === "self_guided";
  const today = todayIn(profile.time_zone);
  const [module, { data: settings }, { data: intake }, photosAllowed, cycleConsent, { data: past }, { data: weighIns }, forms] = await Promise.all([
    moduleFor(supabase, user.id),
    supabase.from("client_settings").select("*").eq("client_id", user.id).maybeSingle(),
    supabase.from("client_intake").select("competes, federation, division, sex, cycle_tracking").eq("client_id", user.id).maybeSingle(),
    hasConsent(supabase, user.id, "progress_photos"),
    hasConsent(supabase, user.id, "cycle_data"),
    supabase.from("checkins").select("*").eq("client_id", user.id).order("created_at", { ascending: false }).limit(8),
    supabase.from("weight_logs").select("weight_kg").eq("client_id", user.id).gte("log_date", addDays(today, -6)).lte("log_date", today),
    // The coach's forms asked at every check-in (0088).
    checkinFormsFor(supabase, user.id),
  ]);
  // The weight box starts with their 7 day average from Home weigh-ins, when they have some.
  // Daily mini check-ins since their last check-in (0094): scores start at the averages, notes are shown.
  const daily = await loadDailyWeek(supabase, user.id, { after: (past?.[0]?.created_at as string | undefined) ?? null, upToDate: today });
  const avg7 = average((weighIns ?? []).map((w) => Number(w.weight_kg)));

  const videos = (past ?? []).flatMap((c) => [c.reply_video_path as string | null, ...replyClipsOf(c).map((x) => x.path)]).filter((p): p is string => !!p);
  const signed: Record<string, string> = {};
  if (videos.length) {
    const { data } = await supabase.storage.from("checkin-replies").createSignedUrls(videos, 3600);
    data?.forEach((d) => d.path && d.signedUrl && (signed[d.path] = d.signedUrl));
  }
  const poses = posesFor(settings?.poses, !!intake?.competes, intake?.division ?? null, intake?.federation ?? null);
  const custom: string[] = (settings as { custom_questions?: string[] } | null)?.custom_questions ?? [];
  const mins = minutesFor(GENERAL.length + MODULES[module].questions.length + custom.length + forms.reduce((n, f) => n + f.questions.length, 0), photosAllowed ? poses.length : 0);
  const cycle = intake?.sex === "female" && !!intake?.cycle_tracking && cycleConsent;
  const { holiday, away } = await nextHoliday(supabase, user.id, today);
  const sg = selfGuided
    ? await Promise.all([
        supabase.from("sg_plans").select("started_at").eq("client_id", user.id).maybeSingle(),
        supabase.from("sg_reviews").select("created_at, outcome, before, after, message, offer_break").eq("client_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        loadPlanCheck(supabase, user.id, profile.country),
      ]).then(([p, r, plan]) => {
        const n = nextCheckinOn(p.data?.started_at ?? null, r.data?.created_at ?? null, past?.[0]?.created_at ?? null, today);
        return { last: r.data as ReviewView | null, next: n.on, week1: n.week1, plan };
      })
    : null;
  const fmt = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: profile.time_zone || "Europe/London" });

  if (sg) {
    return (
      <>
        <span className="eyebrow">{sg.week1 ? "Week 1 check-in" : "Fortnightly check-in"}</span>
        <h1>
          Check-in<span>how&apos;s it going?</span>
        </h1>
        <p className="muted small" style={{ margin: 0 }}>
          {sg.week1
            ? "Your first week done! This check-in is about how your plan fits you, so tweak anything below. Calories, steps and cardio stay as they are until your first review after 2 weeks, because a week of weigh-ins is mostly water."
            : `Every 2 weeks your calories, steps and cardio are reviewed from your weigh-ins, food diary, workouts and this check-in, using rules ${COACH_NAME} set.`}{" "}
          {sg.week1 ? "Check-in" : "Next review"}:{" "}
          {new Date(`${sg.next}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}. Takes about {mins} minutes.{" "}
          <Link href="/app/progress">Your progress photos →</Link>
        </p>
        {sp.break === "ok" ? <p className="alert ok small">Maintenance fortnight started. Enjoy the extra food.</p> : sp.break ? <p className="alert small">{sp.break}</p> : null}
        {away && holiday ? (
          <p className="alert ok small" style={{ margin: 0 }}>
            You&apos;re on holiday until {fmtShort(holiday.ends_on)}, so your targets won&apos;t change while you&apos;re away.
          </p>
        ) : null}
        {sg.last && Date.now() - +new Date(sg.last.created_at) < 3 * 86_400_000 ? (
          <SelfGuidedReview review={sg.last} breakAction={readOnly ? undefined : takeBreak} />
        ) : (
          <CheckinForm
            userId={user.id}
            module={module}
            measurements={!!settings?.measurements}
            cycle={cycle}
            poses={poses}
            custom={custom}
            photosAllowed={photosAllowed}
            lastWeight={past?.find((c) => c.weight_kg != null)?.weight_kg ?? null}
            weekAverage={avg7 != null ? Math.round(avg7 * 10) / 10 : null}
            forms={forms}
            daily={daily}
            selfGuided
          />
        )}
        {sg.plan ? <PlanCheck data={sg.plan} readOnly={readOnly} /> : null}
      </>
    );
  }

  return (
    <>
      <span className="eyebrow">Check-in</span>
      <h1>
        Check-in<span>how&apos;s the week?</span>
      </h1>
      <p className="muted small" style={{ margin: 0 }}>
        Check in any day{settings?.checkin_day ? `. ${COACH_NAME} suggests ${WEEKDAY_NAMES[settings.checkin_day - 1]}s` : ""}. Be honest, it helps more than a perfect week does. Takes about {mins} minutes. <Link href="/app/progress">Your progress photos →</Link> <Link href="/app/forms">Forms →</Link>
      </p>

      {away && holiday ? (
        <p className="alert ok small" style={{ margin: 0 }}>
          You&apos;re on holiday until {fmtShort(holiday.ends_on)}, so check-ins are paused. Send one anyway if you&apos;d like to.
        </p>
      ) : null}

      {(past ?? []).filter((c) => c.coach_reply || c.reply_video_path || replyClipsOf(c).length).slice(0, 1).map((c) => (
        <div key={c.id} className="card">
          <span className="eyebrow">{COACH_NAME}&apos;s reply to your {fmt(c.created_at)} check-in</span>
          {c.reply_video_path && signed[c.reply_video_path] ? <video className="replyvid" src={signed[c.reply_video_path]} controls playsInline preload="metadata" /> : null}
          <ReplyClips clips={replyClipsOf(c)} urls={signed} />
          {c.coach_reply ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.coach_reply}</p> : null}
        </div>
      ))}

      {profile.status === "trial" && past?.length ? (
        <>
        <PlayNote>Your free trial includes one check-in, and you&apos;ve sent it. With coaching you check in every week and {COACH_NAME} replies each time.</PlayNote>
        <Link href="/app/join-coaching" className="card locked no-play">
          <span className="eyebrow">Comes with coaching</span>
          <b>Weekly check-ins</b>
          <span className="muted small">Your free trial includes one check-in, and you&apos;ve sent it. With coaching you check in every week and {COACH_NAME} replies each time. See coaching options ›</span>
        </Link>
        </>
      ) : (
      <CheckinForm
        userId={user.id}
        module={module}
        measurements={!!settings?.measurements}
        cycle={cycle}
        poses={poses}
        custom={custom}
        photosAllowed={photosAllowed}
        lastWeight={past?.find((c) => c.weight_kg != null)?.weight_kg ?? null}
        weekAverage={avg7 != null ? Math.round(avg7 * 10) / 10 : null}
        forms={forms}
        daily={daily}
      />
      )}

      {past?.length ? (
        <div className="card" data-tour="ci-history">
          <h2>Your check-ins</h2>
          {past.map((c) => (
            <details key={c.id} className="ci">
              <summary>
                <span>
                  {fmt(c.created_at)}
                  {c.weight_kg != null ? <span className="muted"> · {c.weight_kg} kg</span> : null}
                </span>
                {c.replied_at ? <span className="chip pink">{COACH_NAME} replied</span> : <span className="chip">With {COACH_NAME}</span>}
              </summary>
              {c.reply_video_path && signed[c.reply_video_path] ? <video className="replyvid" src={signed[c.reply_video_path]} controls playsInline preload="none" /> : null}
              <ReplyClips clips={replyClipsOf(c)} urls={signed} preload="none" />
              {c.coach_reply ? <p className="small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.coach_reply}</p> : null}
              {!c.replied_at ? <p className="muted small" style={{ margin: 0 }}>{COACH_NAME} hasn&apos;t replied to this one yet.</p> : null}
            </details>
          ))}
        </div>
      ) : null}
    </>
  );
}
