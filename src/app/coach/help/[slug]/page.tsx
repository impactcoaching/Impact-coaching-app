import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { COACH_CATEGORIES } from "@/lib/coach-help";
import { coachArticles } from "@/lib/coach-help-view";

export default async function CoachHelpArticle({ params }: { params: Promise<{ slug: string }> }) {
  await requireCoach();
  const { slug } = await params;
  const all = await coachArticles();
  const a = all.find((x) => x.slug === slug);
  if (!a) notFound();
  const cat = COACH_CATEGORIES.find((c) => c.key === a.category);
  const more = all.filter((x) => x.category === a.category && x.slug !== a.slug).slice(0, 4);
  return (
    <>
      <Link href={`/coach/help?cat=${a.category}`} className="small">
        ← {cat?.label ?? "Help"}
      </Link>
      <span className="eyebrow">Help</span>
      <h1>{a.title}</h1>
      <div className="stack" style={{ maxWidth: 640 }}>
        <div className="card help-article">
          {a.intro.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {a.steps?.length ? (
            <ol className="help-steps">
              {a.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          ) : null}
          {a.tips?.length ? (
            <ul className="help-tips">
              {a.tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          ) : null}
          {a.link ? (
            <Link href={a.link.href} className="btn primary block">
              {a.link.label}
            </Link>
          ) : null}
        </div>
        {more.length ? (
          <>
            <span className="eyebrow">More in {cat?.label ?? "Help"}</span>
            <div className="help-list">
              {more.map((m) => (
                <Link key={m.slug} href={`/coach/help/${m.slug}`}>
                  <span>{m.title}</span>
                  <span aria-hidden>›</span>
                </Link>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
