import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { showsKj, todayIn } from "@/lib/nutrition";
import { weekRange } from "@/lib/week-plan";
import { loadWeekPlan } from "@/lib/week-plan-server";
import { WeekAhead } from "./WeekAhead";

export const metadata = { title: "Your week ahead" };

/** The next 7 days of the client's food plan on one page, to read, plan around and download. */
export default async function WeekPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const today = todayIn(profile.time_zone);
  const week = await loadWeekPlan(supabase, profile, today);

  return (
    <>
      <Link href="/app/food" className="small" style={{ textDecoration: "none" }}>
        ‹ Food
      </Link>
      {week ? (
        <WeekAhead userId={user.id} today={today} range={weekRange(today)} plan={week} kj={showsKj(profile.country)} readOnly={readOnly} />
      ) : (
        <>
          <h1>Your week</h1>
          <p className="card muted">Your food for the week shows here once {COACH_NAME} has set your plan.</p>
        </>
      )}
    </>
  );
}
