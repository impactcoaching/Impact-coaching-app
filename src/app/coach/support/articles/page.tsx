import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { ARTICLES, CATEGORIES, PLAN_LABEL, type HelpPlan } from "@/lib/help";
import { deleteHelpArticle, saveHelpArticle } from "@/app/actions/support";

type Row = { id: string; title: string; body: string; category: string; plans: string[]; keywords: string; published: boolean };
const PLANS: HelpPlan[] = ["self", "coached", "trial"];
const ERRORS: Record<string, string> = { fields: "Please fill in the title and the text.", plans: "Tick at least one plan.", save: "That didn't save. Please try again.", sql: "Run 0049_support.sql in Supabase first." };

/** Adam's own help articles, on top of the starter ones built into the app. */
export default async function HelpArticlesPage({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string; error?: string; saved?: string; deleted?: string; from?: string }> }) {
  const { supabase } = await requireCoach();
  const sp = await searchParams;
  const { data, error } = await supabase.from("help_articles").select("id, title, body, category, plans, keywords, published").order("created_at", { ascending: false });
  const mine = (data ?? []) as Row[];
  const editing = sp.edit ? mine.find((r) => r.id === sp.edit) : null;
  const blank: Row = { id: "", title: "", body: "", category: "start", plans: [...PLANS], keywords: "", published: false };
  const form = editing ?? (sp.new ? blank : null);
  const catLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? k;
  return (
    <>
      <Link href="/coach/support" className="small">
        ← Support
      </Link>
      <span className="eyebrow">Support</span>
      <h1>
        Help articles<span>{ARTICLES.length} built in, {mine.length} of yours</span>
      </h1>
      {error ? <p className="alert small" style={{ margin: 0 }}>{ERRORS.sql}</p> : null}
      {sp.saved ? <p className="alert ok small" style={{ margin: 0 }}>Saved.</p> : null}
      {sp.deleted ? <p className="alert ok small" style={{ margin: 0 }}>Deleted.</p> : null}
      {form ? (
        <form action={saveHelpArticle} className="card stack" style={{ gap: 10 }}>
          {sp.from === "reply" ? <p className="alert ok small" style={{ margin: 0 }}>Reply sent. Here&apos;s your answer as a draft article: tidy it, then tick Show to clients.</p> : null}
          {sp.error ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.error] ?? ERRORS.save}</p> : null}
          {form.id ? <input type="hidden" name="id" value={form.id} /> : null}
          <label className="stack" style={{ gap: 4 }}>
            <b className="small">Question</b>
            <input name="title" defaultValue={form.title} maxLength={120} required placeholder="e.g. Can I train 3 days instead of 4?" />
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <b className="small">Answer</b>
            <textarea name="body" defaultValue={form.body} rows={6} maxLength={6000} required />
            <span className="muted small">Leave a blank line between paragraphs.</span>
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <b className="small">Topic</b>
            <select name="category" defaultValue={form.category}>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>
              Who sees it
            </legend>
            <div className="choices tight">
              {PLANS.map((p) => (
                <label key={p} className="choice">
                  <input type="checkbox" name="plans" value={p} defaultChecked={form.plans.includes(p)} />
                  {PLAN_LABEL[p]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="stack" style={{ gap: 4 }}>
            <b className="small">Extra search words (optional)</b>
            <input name="keywords" defaultValue={form.keywords} maxLength={300} placeholder="e.g. days week busy fewer" />
          </label>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" name="published" value="1" defaultChecked={form.published} style={{ width: "auto" }} />
            <span>Show to clients</span>
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary">Save article</button>
            <Link href="/coach/support/articles" className="btn">
              Cancel
            </Link>
          </div>
        </form>
      ) : (
        <Link href="/coach/support/articles?new=1" className="btn primary" style={{ alignSelf: "flex-start" }}>
          Write an article
        </Link>
      )}
      {mine.length ? (
        <div className="help-list">
          {mine.map((r) => (
            <div key={r.id} className="help-row">
              <Link href={`/coach/support/articles?edit=${r.id}`} style={{ flex: 1 }}>
                <span>
                  {r.title}
                  <small>
                    {catLabel(r.category)} · {r.plans.map((p) => PLAN_LABEL[p as HelpPlan] ?? p).join(", ")}
                  </small>
                </span>
              </Link>
              <span className={`chip${r.published ? " pink" : ""}`}>{r.published ? "Live" : "Draft"}</span>
              <form action={deleteHelpArticle}>
                <input type="hidden" name="id" value={r.id} />
                <button className="link small danger">Delete</button>
              </form>
            </div>
          ))}
        </div>
      ) : null}
      <details className="card">
        <summary style={{ fontWeight: 700, cursor: "pointer" }}>Built-in articles ({ARTICLES.length})</summary>
        <ul className="small" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
          {ARTICLES.map((a) => (
            <li key={a.slug}>
              {a.title} <span className="muted">({a.plans ? a.plans.map((p) => PLAN_LABEL[p]).join(", ") : "everyone"})</span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
