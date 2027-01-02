import { loadFeatures } from "@/lib/features-server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { articlesFor, helpPlanFor, usesSupportForm } from "@/lib/help";
import { loadExtraArticles } from "@/lib/support-server";
import { ContactForm } from "./ContactForm";

const ERRORS: Record<string, string> = {
  topic: "Please pick what it's about.",
  body: "Please write a little more (at least a sentence) so I can help.",
  save: "That didn't send. Please try again.",
  sql: "Support messages aren't switched on yet. Please try again soon.",
};

/** Contact support: self-guided and trial clients. Coached clients use Messages. */
export default async function ContactPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase, profile, mode } = await requireClientView();
  const plan = helpPlanFor(profile.status);
  if (!usesSupportForm(plan)) redirect("/app/messages");
  const all = articlesFor(plan, await loadExtraArticles(supabase), await loadFeatures(supabase, profile.id));
  const error = ERRORS[(await searchParams).error ?? ""];
  return (
    <>
      <Link href="/app/help" className="small">
        ← Help
      </Link>
      <span className="eyebrow">Support</span>
      <h1>
        Contact support<span>I&apos;ll reply within 2 working days</span>
      </h1>
      <p className="alert ok small" style={{ margin: 0 }}>
        Support covers the app, billing and how your plan works. Personal coaching advice is part of <span className="no-play"><Link href="/app/join-coaching">coaching with me</Link></span><span className="play-only">coaching with me</span>.
      </p>
      {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
      {mode === "client" ? (
        <ContactForm articles={all.map(({ slug, title, keywords, body }) => ({ slug, title, keywords, body }))} />
      ) : (
        <p className="card muted small" style={{ margin: 0 }}>
          Clients send support requests from here. You&apos;ll see them in Coach, then Support.
        </p>
      )}
    </>
  );
}
