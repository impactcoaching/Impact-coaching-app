import { loadFeatures } from "@/lib/features-server";
import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { ARTICLES, CATEGORIES, MOST_ASKED, articlesFor, helpPlanFor, usesSupportForm } from "@/lib/help";
import { loadExtraArticles } from "@/lib/support-server";
import { HelpSearch } from "./HelpSearch";
import { StillStuck } from "@/components/StillStuck";
import { loadClientVault } from "@/lib/vault-server";
import { getBrand } from "@/lib/brand-server";
import { guideHref } from "@/lib/new-client-guide";
import { hasGuide } from "@/lib/new-client-guide-server";

/** Help centre (Adam, 1 Dec 2026 NZ). Every plan sees it, with articles for their plan. */
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile } = await requireClientView();
  const plan = helpPlanFor(profile.status);
  const all = articlesFor(plan, await loadExtraArticles(supabase), await loadFeatures(supabase, profile.id));
  const catKey = (await searchParams).cat;
  const cat = CATEGORIES.find((c) => c.key === catKey);
  const form = usesSupportForm(plan);
  const contactHref = form ? "/app/help/contact" : "/app/messages";
  const { data: reqs } = form ? await supabase.from("support_requests").select("status").eq("client_id", user.id) : { data: null };
  const answered = (reqs ?? []).filter((r) => r.status === "answered").length;

  if (cat) {
    const list = all.filter((a) => a.category === cat.key);
    return (
      <>
        <Link href="/app/help" className="small">
          ← Help
        </Link>
        <span className="eyebrow">Help</span>
        <h1>{cat.label}</h1>
        <div className="help-list">
          {list.map((a) => (
            <Link key={a.slug} href={`/app/help/${a.slug}`}>
              <span>{a.title}</span>
              <span aria-hidden>›</span>
            </Link>
          ))}
        </div>
        <StillStuck form={form} />
      </>
    );
  }

  const vault = await loadClientVault(supabase, profile);
  const popular = MOST_ASKED[plan].map((s) => ARTICLES.find((a) => a.slug === s)).filter((a) => a && all.includes(a));
  return (
    <>
      <span className="eyebrow">Help</span>
      <h1>
        How can I help?<span>search, or pick a topic</span>
      </h1>
      <HelpSearch articles={all.map(({ slug, title, keywords, body }) => ({ slug, title, keywords, body }))} contactHref={contactHref} />
      {(await hasGuide(profile)) ? (
        <Link href={guideHref()} className="card guide-hot" style={{ textDecoration: "none", color: "var(--fg)", gap: 2 }}>
          <b>New client guide</b>
          <span className="muted small">Your first week, choosing weights, spices and sauces</span>
        </Link>
      ) : null}
      <div className="help-cats">
        {CATEGORIES.map((c) => {
          const n = all.filter((a) => a.category === c.key).length;
          return n ? (
            <Link key={c.key} href={`/app/help?cat=${c.key}`} className="card">
              <b>{c.label}</b>
              <span className="muted small">
                {n} article{n === 1 ? "" : "s"}
              </span>
            </Link>
          ) : null;
        })}
      </div>
      {vault.folders.length ? (
        <Link href="/app/vault" className="card" style={{ textDecoration: "none", color: "var(--fg)", gap: 2 }}>
          <b>Your Vault</b>
          <span className="muted small">Guides, videos and links from {COACH_NAME}</span>
        </Link>
      ) : null}
      <span className="eyebrow">Most asked</span>
      <div className="help-list">
        {popular.map((a) => (
          <Link key={a!.slug} href={`/app/help/${a!.slug}`}>
            <span>{a!.title}</span>
            <span aria-hidden>›</span>
          </Link>
        ))}
      </div>
      <StillStuck form={form} />
      {form && reqs?.length ? (
        <Link href="/app/help/requests" className="btn block">
          My requests{answered ? ` (${answered} answered)` : ""}
        </Link>
      ) : null}
      <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
        <Link href="/privacy">Privacy policy</Link> · <Link href="/account/password">Change password</Link> · <Link href="/app/delete-account">Delete my account</Link>
      </p>
    </>
  );
}
