import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { todayIn } from "@/lib/nutrition";
import { weekOf } from "@/lib/cardio";
import { stageBasics } from "@/lib/stage-server";
import { practicePoses, weeksOut, type PoseMark } from "@/lib/stage";
import { PosingPractice, type RoundView } from "./PosingPractice";
import { getBrand } from "@/lib/brand-server";

export default async function PosingPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const { intake, settings, competes, showDate } = await stageBasics(supabase, user.id);
  if (!competes) {
    return (
      <>
        <span className="eyebrow">Train · Posing</span>
        <h1>
          Posing<span>for competitors</span>
        </h1>
        <p className="card muted">Posing practice is for clients getting ready for a show. If you&apos;re thinking about competing, have a word with {COACH_NAME}.</p>
        <Link href="/app/train" className="btn">
          Back to Train
        </Link>
      </>
    );
  }
  const today = todayIn(profile.time_zone);
  const week = weekOf(today);
  const [{ data: logs }, { data: rounds }] = await Promise.all([
    supabase.from("posing_logs").select("id, log_date, minutes").eq("client_id", user.id).gte("log_date", week.start).lte("log_date", week.end).order("log_date"),
    supabase.from("posing_rounds").select("*").eq("client_id", user.id).order("created_at", { ascending: false }).limit(4),
  ]);
  const list = rounds ?? [];
  const sign = async (bucket: string, paths: string[]) => {
    const out: Record<string, string> = {};
    if (!paths.length) return out;
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    data?.forEach((d) => d.path && d.signedUrl && (out[d.path] = d.signedUrl));
    return out;
  };
  const [mine, replies] = await Promise.all([
    sign("set-videos", list.map((r) => r.video_path as string)),
    sign("checkin-replies", list.map((r) => r.reply_video_path as string | null).filter((p): p is string => !!p)),
  ]);
  const views: RoundView[] = list.map((r) => ({
    id: r.id,
    sentAt: r.created_at,
    video: mine[r.video_path] ?? null,
    note: r.client_note,
    repliedAt: r.replied_at,
    reply: r.reply_video_path ? (replies[r.reply_video_path] ?? null) : null,
    coachNote: r.coach_note,
    feedback: (r.feedback ?? {}) as Record<string, PoseMark>,
  }));
  const out = showDate ? weeksOut(showDate, today) : null;

  return (
    <>
      <Link href="/app/train" className="small">
        ← Train
      </Link>
      <span className="eyebrow">Train · Posing{intake?.division ? ` · ${intake.division}` : ""}</span>
      <h1>
        Posing<span>{out != null && out >= 0 ? `${out} weeks out` : "stage ready"}</span>
      </h1>
      <PosingPractice
        userId={user.id}
        today={today}
        weekDates={week.dates}
        poses={practicePoses(settings?.poses as string[] | null, intake?.division ?? null, intake?.federation ?? null)}
        hold={(settings?.posing_hold_s as number | null) ?? 20}
        target={{ sessions: (settings?.posing_sessions as number | null) ?? null, minutes: (settings?.posing_minutes as number | null) ?? null }}
        logs={(logs ?? []).map((l) => ({ id: l.id as string, date: l.log_date as string, minutes: Number(l.minutes) }))}
        rounds={views}
        canSend={profile.status !== "trial" && profile.status !== "self_guided" && !readOnly}
      />
    </>
  );
}
