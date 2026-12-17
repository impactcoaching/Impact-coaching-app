import { loadFeatures } from "@/lib/features-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { CATEGORIES, articlesFor, helpPlanFor, usesSupportForm } from "@/lib/help";
import { loadExtraArticles } from "@/lib/support-server";
import { Helpful } from "./Helpful";

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, profile } = await requireClientView();
  const plan = helpPlanFor(profile.status);
  const a = articlesFor(plan, await loadExtraArticles(supabase), await loadFeatures(supabase, profile.id)).find((x) => x.slug === slug);
  if (!a) notFound();
  const cat = CATEGORIES.find((c) => c.key === a.category);
  return (
    <>
      <Link href={`/app/help?cat=${a.category}`} className="small">
        ← {cat?.label ?? "Help"}
      </Link>
      <span className="eyebrow">Help</span>
      <h1>{a.title}</h1>
      <div className="card help-article">
        {a.body.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        {a.link ? (
          <Link href={a.link.href} className={a.link.href === "/app/join-coaching" ? "btn primary block no-play" : "btn primary block"}>
            {a.link.label}
          </Link>
        ) : null}
      </div>
      <Helpful form={usesSupportForm(plan)} />
    </>
  );
}
