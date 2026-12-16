import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { loadBusinessLimits } from "@/lib/features-server";
import { importsLeft } from "@/app/actions/plan-import";
import { IMPORT_MONTHLY_CAP } from "@/lib/plan-import";
import { LibraryTabs } from "@/components/LibraryTabs";
import type { Food } from "@/lib/nutrition";
import { ImportMealPlan } from "./ImportMealPlan";

// Reading a long PDF can take a minute or two.
export const maxDuration = 300;

export default async function Page() {
  const { supabase, user, profile } = await requireCoach();
  const [limits, left, { data: foods }] = await Promise.all([
    loadBusinessLimits(supabase),
    importsLeft(supabase),
    // Shared foods only, as in the template editor: a client's own foods stay with that client.
    supabase.from("foods").select("*").is("owner_id", null).order("name"),
  ]);
  const off = !aiEnabled() || !limits.ai;
  return (
    <>
      <span className="eyebrow">Library</span>
      <h1>
        Import
        <span>a meal plan</span>
      </h1>
      <LibraryTabs active="nutrition" />
      <p style={{ margin: 0 }}>
        <Link href="/coach/library/nutrition" className="small">
          Back to nutrition plans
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
        <ImportMealPlan userId={user.id} left={left.left} cap={IMPORT_MONTHLY_CAP} foods={(foods ?? []) as Food[]} country={profile.country ?? null} />
      )}
    </>
  );
}
