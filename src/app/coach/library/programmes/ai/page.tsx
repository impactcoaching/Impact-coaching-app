import Link from "next/link";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { loadBusinessLimits, loadFeatures } from "@/lib/features-server";
import { templateAnswers } from "@/lib/schemas";
import { fitAnswers } from "@/lib/template-brief";
import { trainingBody } from "@/lib/templates";
import { LibraryTabs } from "@/components/LibraryTabs";
import { TemplateBrief } from "./TemplateBrief";

// A 6-day draft can take a couple of minutes.
export const maxDuration = 300;

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const { supabase } = await requireCoach();
  const [limits, features, answers] = await Promise.all([
    loadBusinessLimits(supabase),
    loadFeatures(supabase),
    // "Change the answers" on a template built here: start from what it was built with.
    (async () => {
      const id = z.string().uuid().safeParse(from);
      if (!id.success) return null;
      const { data } = await supabase.from("templates").select("body").eq("id", id.data).eq("kind", "training").maybeSingle();
      const a = templateAnswers.safeParse(data ? trainingBody(data.body).brief : null);
      return a.success ? fitAnswers(a.data) : null;
    })(),
  ]);
  return (
    <>
      <span className="eyebrow">Library</span>
      <h1>
        Build a template
        <span>with AI</span>
      </h1>
      <LibraryTabs active="programmes" />
      <p style={{ margin: 0 }}>
        <Link href="/coach/library/programmes" className="small">
          Back to programmes
        </Link>
      </p>
      {!aiEnabled() || !limits.ai ? (
        <div className="card">
          <h2>AI drafting is off</h2>
          <p className="muted" style={{ margin: 0 }}>
            It isn&apos;t switched on for this account.
          </p>
        </div>
      ) : (
        <TemplateBrief start={answers} intensifiers={features.intensifiers} />
      )}
    </>
  );
}
