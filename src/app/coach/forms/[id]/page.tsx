import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { cancelSend, deleteForm, removeFromCheckin, stopRepeat } from "@/app/actions/forms";
import type { FormQuestion } from "@/lib/forms";
import { FormEditor } from "./FormEditor";

const fmt = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Build one form, send it, and see who has it. */
export default async function CoachFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase } = await requireCoach();
  const [{ data: form }, { data: people }, { data: sends }, { data: repeats }, { data: inCheckin }] = await Promise.all([
    supabase.from("forms").select("id, title, intro, category, questions").eq("id", id).maybeSingle(),
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").not("status", "in", "(signing_up,ended)").order("full_name"),
    supabase.from("form_sends").select("id, client_id, status, due_on, submitted_at, created_at").eq("form_id", id).is("checkin_id", null).order("created_at", { ascending: false }).limit(200),
    supabase.from("form_repeats").select("id, client_id, every_weeks, next_on").eq("form_id", id),
    supabase.from("form_checkin_clients").select("client_id").eq("form_id", id),
  ]);
  if (!form) notFound();
  const clients = (people ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string | null) || "No name yet" }));
  const name = new Map(clients.map((c) => [c.id, c.name]));
  const open = (sends ?? []).filter((s) => s.status === "open");
  const done = (sends ?? []).filter((s) => s.status === "done");

  return (
    <>
      <Link href="/coach/forms" className="small">
        ‹ Forms
      </Link>
      <h1>{form.title}</h1>
      <FormEditor form={{ ...form, questions: (form.questions ?? []) as FormQuestion[] }} clients={clients} />

      {inCheckin?.length || repeats?.length || open.length || done.length ? (
        <div className="card stack" style={{ gap: 10 }}>
          <h2>Who has it</h2>
          {inCheckin?.length ? (
            <div className="help-list">
              {inCheckin.map((c) => (
                <div key={c.client_id} className="help-row">
                  <span>
                    {name.get(c.client_id) ?? "Client"} <small className="muted">· in every check-in</small>
                  </span>
                  <form action={removeFromCheckin}>
                    <input type="hidden" name="form_id" value={id} />
                    <input type="hidden" name="client_id" value={c.client_id} />
                    <button className="link small danger">Take off</button>
                  </form>
                </div>
              ))}
            </div>
          ) : null}
          {repeats?.length ? (
            <div className="help-list">
              {repeats.map((r) => (
                <div key={r.id} className="help-row">
                  <span>
                    {name.get(r.client_id) ?? "Client"}{" "}
                    <small className="muted">
                      · every {r.every_weeks} weeks, next {fmt(r.next_on)}
                    </small>
                  </span>
                  <form action={stopRepeat}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="form_id" value={id} />
                    <button className="link small danger">Stop</button>
                  </form>
                </div>
              ))}
            </div>
          ) : null}
          {open.length ? (
            <div className="help-list">
              {open.map((s) => (
                <div key={s.id} className="help-row">
                  <span>
                    {name.get(s.client_id) ?? "Client"} <small className="muted">· waiting{s.due_on ? `, due ${fmt(s.due_on)}` : ""}</small>
                  </span>
                  <form action={cancelSend}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="form_id" value={id} />
                    <button className="link small danger">Take back</button>
                  </form>
                </div>
              ))}
            </div>
          ) : null}
          {done.length ? (
            <div className="help-list">
              {done.map((s) => (
                <Link key={s.id} href={`/coach/clients/${s.client_id}/forms#f-${s.id}`}>
                  <span>
                    {name.get(s.client_id) ?? "Client"} <small className="muted">· answered {s.submitted_at ? fmt(s.submitted_at) : ""}</small>
                  </span>
                  <span aria-hidden>›</span>
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <details className="small">
        <summary className="muted">Delete this form</summary>
        <form action={deleteForm} className="row" style={{ marginTop: 8 }}>
          <input type="hidden" name="id" value={id} />
          <span className="muted">Unanswered copies go too. Answers already given stay.</span>
          <button className="btn danger small">Delete form</button>
        </form>
      </details>
    </>
  );
}
