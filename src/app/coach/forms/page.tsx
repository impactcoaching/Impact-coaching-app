import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { createForm } from "@/app/actions/forms";
import { formsNeedSql } from "@/lib/forms-server";
import { STARTERS, type FormQuestion } from "@/lib/forms";

const ERRORS: Record<string, string> = { save: "That didn't save. Please try again.", sql: "Run 0088_custom_forms.sql in Supabase first." };
const fmt = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The coach's own forms: build them, send them, see what's come back. */
export default async function CoachFormsPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { supabase } = await requireCoach();
  const sp = await searchParams;
  const [f, sends, repeats, inCheckin, people] = await Promise.all([
    supabase.from("forms").select("id, title, category, questions, updated_at").order("updated_at", { ascending: false }),
    supabase.from("form_sends").select("id, form_id, client_id, title, status, submitted_at, seen_at, checkin_id").order("created_at", { ascending: false }).limit(500),
    supabase.from("form_repeats").select("form_id"),
    supabase.from("form_checkin_clients").select("form_id"),
    supabase.from("profiles").select("id, full_name").eq("role", "client"),
  ]);
  const sql = formsNeedSql(f.error);
  const forms = (f.data ?? []) as { id: string; title: string; category: string; questions: FormQuestion[]; updated_at: string }[];
  const all = (sends.data ?? []) as { id: string; form_id: string | null; client_id: string; title: string; status: string; submitted_at: string | null; seen_at: string | null; checkin_id: string | null }[];
  const name = new Map((people.data ?? []).map((p) => [p.id as string, (p.full_name as string | null) || "No name yet"]));
  const fresh = all.filter((s) => s.status === "done" && !s.seen_at).sort((a, b) => (b.submitted_at ?? "").localeCompare(a.submitted_at ?? ""));
  const waiting = all.filter((s) => s.status === "open").length;
  const n = (rows: { form_id: string | null }[] | null, id: string) => (rows ?? []).filter((r) => r.form_id === id).length;
  const meta = (x: (typeof forms)[number]) => {
    const parts = [`${x.questions.length} question${x.questions.length === 1 ? "" : "s"}`];
    const sent = n(all.filter((s) => !s.checkin_id), x.id);
    if (sent) parts.push(`sent ${sent}×`);
    const c = n(inCheckin.data, x.id);
    if (c) parts.push(`in check-ins for ${c}`);
    const r = n(repeats.data, x.id);
    if (r) parts.push(`repeats for ${r}`);
    return parts.join(" · ");
  };

  return (
    <>
      <span className="eyebrow">Coach</span>
      <h1>
        Forms<span>ask clients anything</span>
      </h1>
      {sql ? <p className="alert small" style={{ margin: 0 }}>{ERRORS.sql}</p> : null}
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.error] ?? ERRORS.save}</p> : null}
      {sp.deleted ? <p className="alert ok small" style={{ margin: 0 }}>Form deleted. Answers already given stay on clients&apos; pages.</p> : null}

      {fresh.length ? (
        <div className="card">
          <h2>New answers</h2>
          <div className="help-list">
            {fresh.slice(0, 20).map((s) => (
              <Link key={s.id} href={`/coach/clients/${s.client_id}/forms#f-${s.id}`}>
                <span>
                  <b>{name.get(s.client_id) ?? "Client"}</b> <span className="muted">· {s.title}</span>
                </span>
                <span className="muted small">{s.submitted_at ? fmt(s.submitted_at) : ""}</span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Your forms</h2>
        <form action={createForm}>
          <button className="btn primary">+ New form</button>
        </form>
      </div>
      {forms.length ? (
        <div className="help-list">
          {forms.map((x) => (
            <Link key={x.id} href={`/coach/forms/${x.id}`}>
              <span>
                {x.title}
                <small className="muted" style={{ display: "block" }}>
                  {meta(x)}
                </small>
              </span>
              <span aria-hidden>›</span>
            </Link>
          ))}
        </div>
      ) : !sql ? (
        <p className="muted small" style={{ margin: 0 }}>
          No forms yet. Start blank or from one below.
        </p>
      ) : null}
      {waiting ? (
        <p className="muted small" style={{ margin: 0 }}>
          {waiting} waiting to be filled in.
        </p>
      ) : null}

      <div className="card">
        <h2>Ready-made</h2>
        <span className="muted small">Copies into your forms, ready to change.</span>
        <div className="row" style={{ gap: 8 }}>
          {STARTERS.map((s) => (
            <form key={s.key} action={createForm}>
              <input type="hidden" name="starter" value={s.key} />
              <button className="btn small">+ {s.title}</button>
            </form>
          ))}
        </div>
      </div>
    </>
  );
}
