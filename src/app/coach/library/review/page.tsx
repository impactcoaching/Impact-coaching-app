import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { workoutxReady } from "@/lib/workoutx";
import { ReviewMatches } from "./ReviewMatches";

export const maxDuration = 60;

export default async function ReviewPage() {
  const { supabase } = await requireCoach();
  const [{ data }, { data: isAdmin }] = await Promise.all([
    supabase.from("exercises").select("*").eq("wx_auto", true).is("demo_path", null).order("muscle").order("name"),
    supabase.rpc("is_platform_admin"),
  ]);
  // Shared library rows are checked by the platform owner; a coach checks their own and their clients'.
  const rows = (data ?? [])
    .filter((e) => isAdmin === true || e.coach_id || e.owner_id)
    .map((e) => ({ id: e.id as string, name: e.name as string, muscle: e.muscle as string }));
  return (
    <>
      <Link href="/coach/library" className="small muted">
        ← Library
      </Link>
      <h1>
        Check stock demos<span>{rows.length} to check</span>
      </h1>
      {!workoutxReady() ? <p className="alert">Stock demos aren&apos;t switched on.</p> : <ReviewMatches rows={rows} />}
    </>
  );
}
