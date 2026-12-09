import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { exercisesFor } from "@/lib/exercise-scope";
import { loadBusinessLimits } from "@/lib/features-server";
import { importsLeft } from "@/app/actions/plan-import";
import { IMPORT_MONTHLY_CAP } from "@/lib/plan-import";
import { LibraryTabs } from "@/components/LibraryTabs";
import type { LibExercise } from "@/components/ExerciseSearch";
import { ImportProgramme } from "./ImportProgramme";

// Reading a long PDF can take a minute or two.
export const maxDuration = 300;

export default async function Page() {
  const { supabase, user } = await requireCoach();
  const [limits, left, library] = await Promise.all([
    loadBusinessLimits(supabase),
    importsLeft(supabase),
    exercisesFor<LibExercise>(supabase, "id, name, muscle, equipment", null),
  ]);
  const off = !aiEnabled() || !limits.ai;
  return (
    <>
      <span className="eyebrow">Library</span>
      <h1>
        Import
        <span>a programme</span>
      </h1>
      <LibraryTabs active="programmes" />
      <p style={{ margin: 0 }}>
        <Link href="/coach/library/programmes" className="small">
          Back to programmes
        </Link>
      </p>
      {off ? (
        <div className="card">
          <h2>Importing is off</h2>
          <p className="muted" style={{ margin: 0 }}>
            It uses AI, which isn&apos;t switched on for this account.
          </p>
        </div>
      ) : "error" in left ? (
        <p className="alert error">{left.error}</p>
      ) : (
        <ImportProgramme userId={user.id} left={left.left} cap={IMPORT_MONTHLY_CAP} library={library.map((e) => ({ ...e, equipment: e.equipment ?? [] }))} />
      )}
    </>
  );
}
