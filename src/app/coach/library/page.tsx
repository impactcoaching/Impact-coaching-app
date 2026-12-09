import { requireCoach } from "@/lib/auth";
import { MUSCLES } from "@/lib/options";
import { demoSource, type DemoFields } from "@/lib/demos";
import { workoutxReady } from "@/lib/workoutx";
import { LibraryList, type LibraryExercise } from "./LibraryList";
import { LibraryTabs } from "@/components/LibraryTabs";

export const maxDuration = 60;

export default async function LibraryPage() {
  const { supabase } = await requireCoach();
  const [{ data }, { data: isAdmin }] = await Promise.all([
    supabase.from("exercises").select("*").order("muscle").order("name"),
    supabase.rpc("is_platform_admin"),
  ]);
  const stockOn = workoutxReady();
  const list: LibraryExercise[] = (data ?? []).map((e) => {
    // Shared library rows are matched and checked by the platform owner; a coach does their own and their clients'.
    const matchable = !e.demo_path && (isAdmin === true || Boolean(e.coach_id) || Boolean(e.owner_id));
    return {
      id: e.id,
      name: e.name,
      muscle: e.muscle,
      equipment: e.equipment ?? [],
      source: demoSource(e as DemoFields, stockOn),
      auto: stockOn && Boolean(e.wx_auto) && matchable,
      matchable,
    };
  });
  const muscles = [...new Set([...MUSCLES, ...list.map((e) => e.muscle)])];
  return (
    <>
      <span className="eyebrow">Library</span>
      <h1>
        Exercises
        <span>and their demos</span>
      </h1>
      <LibraryTabs active="exercises" />
      <LibraryList exercises={list} muscles={muscles} stockReady={stockOn} />
    </>
  );
}

