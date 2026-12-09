import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { COACH_CATEGORIES } from "@/lib/coach-help";
import { coachArticles, forSearch } from "@/lib/coach-help-view";
import { HelpSearch } from "@/app/app/help/HelpSearch";

const START = ["first-steps", "two-step", "add-client", "features"];

/** Coach help (9 Dec 2026 NZ): how everything works, for any coach on the app. */
export default async function CoachHelpPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  await requireCoach();
  const all = await coachArticles();
  const catKey = (await searchParams).cat;
  const cat = COACH_CATEGORIES.find((c) => c.key === catKey);

  if (cat) {
    return (
      <>
        <Link href="/coach/help" className="small">
          ← Help
        </Link>
        <span className="eyebrow">Help</span>
        <h1>{cat.label}</h1>
        <div className="help-list" style={{ maxWidth: 640 }}>
          {all
            .filter((a) => a.category === cat.key)
            .map((a) => (
              <Link key={a.slug} href={`/coach/help/${a.slug}`}>
                <span>{a.title}</span>
                <span aria-hidden>›</span>
              </Link>
            ))}
        </div>
      </>
    );
  }

  const start = START.map((s) => all.find((a) => a.slug === s)).filter((a) => !!a);
  return (
    <>
      <span className="eyebrow">Help</span>
      <h1>
        How it works<span>search, or pick a topic</span>
      </h1>
      <div className="stack" style={{ maxWidth: 640 }}>
        <HelpSearch articles={forSearch(all)} base="/coach/help" placeholder="Try 'add client' or 'features'" />
        <div className="help-cats">
          {COACH_CATEGORIES.map((c) => {
            const n = all.filter((a) => a.category === c.key).length;
            return n ? (
              <Link key={c.key} href={`/coach/help?cat=${c.key}`} className="card">
                <b>{c.label}</b>
                <span className="muted small">
                  {n} article{n === 1 ? "" : "s"}
                </span>
              </Link>
            ) : null;
          })}
        </div>
        <span className="eyebrow">New here? Start with these</span>
        <div className="help-list">
          {start.map((a) => (
            <Link key={a.slug} href={`/coach/help/${a.slug}`}>
              <span>{a.title}</span>
              <span aria-hidden>›</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
