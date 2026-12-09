import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { addDays, todayIn } from "@/lib/nutrition";
import { daysUntil, shortDate } from "@/lib/peak";
import { recoveryPlan, seedPrepTasks, stageBasics } from "@/lib/stage-server";
import { sortTasks, weeksOut, type PrepTask } from "@/lib/stage";
import { PrepChecklist } from "./PrepChecklist";
import { getBrand } from "@/lib/brand-server";

export default async function PrepPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const { intake, competes, showDate } = await stageBasics(supabase, user.id);
  if (!competes) {
    return (
      <>
        <span className="eyebrow">My prep</span>
        <h1>
          My prep<span>for competitors</span>
        </h1>
        <p className="card muted">This page is for clients getting ready for a show.</p>
        <Link href="/app" className="btn">
          Back to Home
        </Link>
      </>
    );
  }
  if (!readOnly) await seedPrepTasks(supabase, user.id, intake?.division ?? null, intake?.sex ?? null);
  const today = todayIn(profile.time_zone);
  const [{ data: rows }, recovery] = await Promise.all([
    supabase.from("prep_tasks").select("*").eq("client_id", user.id),
    recoveryPlan(supabase, user.id),
  ]);
  const tasks = sortTasks((rows ?? []) as PrepTask[]);
  const days = showDate ? daysUntil(showDate, today) : null;
  const out = showDate ? weeksOut(showDate, today) : null;
  const recWeeks = recovery?.weeks ?? 8;

  // Where they are: off-season, prep (last 20 weeks), peak week (last 6 days), show day, recovery.
  // No show date yet: the phase they told us (off-season or prep).
  const phase = days == null ? (intake?.comp_phase === "offseason" ? "off" : "prep") : days > 140 ? "off" : days > 6 ? "prep" : days > 0 ? "peak" : days === 0 ? "show" : "recovery";
  const order = ["off", "prep", "peak", "show", "recovery"];
  const cls = (p: string) => (p === phase ? "ph now" : order.indexOf(p) < order.indexOf(phase) ? "ph past" : "ph");
  const where = [intake?.federation, intake?.division].filter(Boolean).join(" ");

  return (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <span className="eyebrow">My prep{where ? ` · ${where}` : ""}</span>
      <h1>
        {days == null ? "My prep" : days > 0 ? (days >= 14 ? `${out} weeks` : `${days} day${days === 1 ? "" : "s"}`) : days === 0 ? "Show day" : "Show done"}
        <span>{days == null ? "show date to come" : days > 0 ? "to show day" : days === 0 ? "go get it" : "well done"}</span>
      </h1>
      <section className="card">
        <div className="st-tl">
          <div className={cls("off")}>
            <span className="dot" />
            <span>
              <b>Off-season{phase === "off" ? " · you're here" : ""}</b>
              <small>Building the shape you&apos;ll bring to stage.</small>
            </span>
          </div>
          <div className={cls("prep")}>
            <span className="dot" />
            <span>
              <b>Prep{phase === "prep" ? " · you're here" : ""}</b>
              <small>{showDate ? `From ${shortDate(addDays(showDate, -140))}. ` : ""}Getting lean, posing builds up week by week.</small>
            </span>
          </div>
          <div className={cls("peak")}>
            <span className="dot" />
            <span>
              <b>Peak week{phase === "peak" ? " · you're here" : ""}</b>
              <small>{showDate ? `From ${shortDate(addDays(showDate, -6))}. ` : ""}{COACH_NAME}&apos;s plan for each day.</small>
            </span>
          </div>
          <div className={cls("show")}>
            <span className="dot" />
            <span>
              <b>Show day</b>
              <small>{showDate ? shortDate(showDate) : `${COACH_NAME} will add your date`}</small>
            </span>
          </div>
          <div className={cls("recovery")}>
            <span className="dot" />
            <span>
              <b>Recovery{phase === "recovery" ? " · you're here" : ""}</b>
              <small>About {recWeeks} weeks easing back to normal food, planned with {COACH_NAME}.</small>
            </span>
          </div>
        </div>
      </section>
      <PrepChecklist clientId={user.id} tasks={tasks} weeksOut={out} readOnly={readOnly} />
    </>
  );
}
