import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { loadFeatures } from "@/lib/features-server";
import { GUIDES, guideHref } from "@/lib/new-client-guide";
import { hasGuide } from "@/lib/new-client-guide-server";
import { StillStuck } from "@/components/StillStuck";

/** New client guide (Adam, 2 Jan 2027 NZ): the list of short pages. */
export default async function GuidePage() {
  const { supabase, user, profile } = await requireClientView();
  if (!(await hasGuide(profile))) notFound();
  const f = await loadFeatures(supabase, user.id);
  return (
    <>
      <Link href="/app/help" className="small">
        ← Help
      </Link>
      <h1>
        New client<span>guide</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        Short answers to what most people ask in their first few weeks. Each one takes about a minute.
      </p>
      <div className="help-list">
        {GUIDES.filter((g) => !g.needs || f[g.needs]).map((g) => (
          <Link key={g.slug} href={guideHref(g.slug)}>
            <span>
              <b>{g.title}</b>
              <small>{g.hint}</small>
            </span>
            <span aria-hidden>›</span>
          </Link>
        ))}
      </div>
      {f.messages ? <StillStuck form={false} /> : null}
    </>
  );
}
