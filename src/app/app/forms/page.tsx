import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { formsNeedSql } from "@/lib/forms-server";
import { minutesFor, type FormQuestion } from "@/lib/forms";

const fmt = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Forms from the coach: ones to fill in, then ones already sent. */
export default async function ClientFormsPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, user } = await requireClientView();
  const { data, error } = await supabase
    .from("form_sends")
    .select("id, title, questions, status, due_on, submitted_at, created_at, checkin_id")
    .eq("client_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as { id: string; title: string; questions: FormQuestion[]; status: string; due_on: string | null; submitted_at: string | null; created_at: string; checkin_id: string | null }[];
  const open = rows.filter((r) => r.status === "open");
  const done = rows.filter((r) => r.status === "done");
  return (
    <>
      <span className="eyebrow">Forms</span>
      <h1>
        Forms<span>from {COACH_NAME}</span>
      </h1>
      {formsNeedSql(error) ? <p className="muted small">Nothing here yet.</p> : null}
      {open.length ? (
        <div className="help-list">
          {open.map((r) => (
            <Link key={r.id} href={`/app/forms/${r.id}`}>
              <span>
                {r.title}
                <small className="muted" style={{ display: "block" }}>
                  {r.questions.length} question{r.questions.length === 1 ? "" : "s"} · about {minutesFor(r.questions)} min{r.due_on ? ` · due ${fmt(r.due_on)}` : ""}
                </small>
              </span>
              <span aria-hidden>›</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          Nothing to fill in right now.
        </p>
      )}
      {done.length ? (
        <>
          <h2>Sent</h2>
          <div className="help-list">
            {done.map((r) => (
              <Link key={r.id} href={`/app/forms/${r.id}`}>
                <span>
                  {r.title}
                  <small className="muted" style={{ display: "block" }}>
                    {r.checkin_id ? "With your check-in · " : ""}
                    {fmt(r.submitted_at ?? r.created_at)}
                  </small>
                </span>
                <span aria-hidden>›</span>
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
