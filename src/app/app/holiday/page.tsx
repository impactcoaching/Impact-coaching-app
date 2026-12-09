import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { addDays, todayIn } from "@/lib/nutrition";
import { daysUntil } from "@/lib/peak";
import { nextHoliday, stageBasics } from "@/lib/stage-server";
import { HOLIDAY_SHOW_GUARD_DAYS } from "@/lib/stage";
import { HolidayForm } from "./HolidayForm";
import { getBrand } from "@/lib/brand-server";

export default async function HolidayPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const today = todayIn(profile.time_zone);
  const [{ holiday, away }, { competes, showDate }] = await Promise.all([nextHoliday(supabase, user.id, today), stageBasics(supabase, user.id)]);
  const toShow = competes && showDate ? daysUntil(showDate, today) : null;
  const nearShow = toShow != null && toShow >= 0 && toShow <= HOLIDAY_SHOW_GUARD_DAYS;
  return (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <span className="eyebrow">Holiday mode</span>
      <h1>
        Going away<span>{away ? "enjoy it" : "sorted in two taps"}</span>
      </h1>
      <p className="muted small" style={{ margin: 0 }}>
        Your workouts switch to what you&apos;ll have with you, food gets simpler if you want, and check-ins pause until you&apos;re back. {COACH_NAME} can see your dates.
      </p>
      {nearShow ? (
        <p className="alert small" style={{ margin: 0 }}>
          You&apos;re within 8 weeks of your show, so your food stays as it is. Workouts can still switch to hotel or no-gym versions. Mention the trip in your next check-in so {COACH_NAME} can plan around it.
        </p>
      ) : null}
      <HolidayForm
        holiday={holiday}
        away={away}
        today={today}
        defaultStart={addDays(today, 7)}
        nearShow={nearShow}
        readOnly={readOnly}
      />
    </>
  );
}
