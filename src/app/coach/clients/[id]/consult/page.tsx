import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { SaveButton } from "@/components/SaveButton";
import { saveConsult } from "@/app/actions/onboard";
import { CONSULT } from "@/lib/consult";

/** The consult (0095): the coach's notes on a client's goals, history and life. Only the coach sees it. */
export default async function ConsultPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireCoach();
  const [{ data: c }, { data: row, error }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("id", id).eq("role", "client").maybeSingle(),
    supabase.from("client_consults").select("answers, updated_at").eq("client_id", id).maybeSingle(),
  ]);
  if (!c) notFound();
  const a = (row?.answers ?? {}) as Record<string, string | number>;
  return (
    <>
      <Link href={`/coach/clients/${id}`} className="small">
        ← {c.full_name || "Client"}
      </Link>
      <h1>
        Consult<span>{c.full_name}</span>
      </h1>
      <ClientTabs id={id} active="overview" />
      {error ? (
        <p className="alert" role="alert">
          Run 0095_in_person_clients.sql in Supabase first.
        </p>
      ) : (
        <form action={saveConsult} className="stack" style={{ maxWidth: 760 }}>
          <input type="hidden" name="client" value={id} />
          <p className="muted small" style={{ margin: 0 }}>
            Only you see this.
            {row?.updated_at ? ` Last changed ${new Date(row.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : ""}
            {typeof a.signed_name === "string" ? ` Health check and consent signed by ${a.signed_name}${typeof a.signed_at === "string" ? ` on ${new Date(a.signed_at).toLocaleDateString("en-GB")}` : ""}.` : ""}
          </p>
          {sp.saved ? (
            <p className="alert ok" role="status">
              Saved.
            </p>
          ) : sp.error ? (
            <p className="alert error" role="alert">
              That didn&apos;t save. Try again.
            </p>
          ) : null}
          {CONSULT.map((sec) => (
            <section key={sec.id} className="card stack">
              <h2>{sec.label}</h2>
              {sec.questions.map((q) =>
                q.kind === "scale" ? (
                  <label key={q.id} className="field">
                    {q.q}
                    <select className="ctl" name={`consult_${q.id}`} defaultValue={typeof a[q.id] === "number" ? String(a[q.id]) : ""} style={{ maxWidth: 160 }}>
                      <option value="">Not asked</option>
                      {Array.from({ length: 10 }, (_, n) => n + 1).map((n) => (
                        <option key={n} value={n}>
                          {n} out of 10
                        </option>
                      ))}
                    </select>
                    {q.hint ? <span className="hint small">{q.hint}</span> : null}
                  </label>
                ) : (
                  <label key={q.id} className="field">
                    {q.q}
                    <textarea className="ctl" name={`consult_${q.id}`} rows={2} maxLength={2000} defaultValue={typeof a[q.id] === "string" ? String(a[q.id]) : ""} />
                  </label>
                ),
              )}
            </section>
          ))}
          <SaveButton label="Save consult" />
        </form>
      )}
    </>
  );
}
