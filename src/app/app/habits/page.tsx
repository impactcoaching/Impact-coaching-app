import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { loadHome } from "@/lib/home-server";
import { HabitsToday } from "@/components/home/HabitsToday";
import { getBrand } from "@/lib/brand-server";

export default async function HabitsPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, profile, readOnly } = await requireClientView();
  const h = await loadHome(supabase, profile);
  return (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <span className="eyebrow">Habits</span>
      <h1>
        Habits<span>from {COACH_NAME}</span>
      </h1>
      {h.habits.all.length ? (
        <HabitsToday date={h.today} habits={h.habits.all} values={h.habits.values} total={h.habits.all.length} readOnly={readOnly} />
      ) : (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            {COACH_NAME} hasn&apos;t set any habits for you yet.
          </p>
        </div>
      )}
    </>
  );
}
