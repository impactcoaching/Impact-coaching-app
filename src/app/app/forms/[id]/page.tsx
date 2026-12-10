import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { SEND_COLS, signFormPhotos } from "@/lib/forms-server";
import { answerText, minutesFor, type SendRow } from "@/lib/forms";
import { FillForm } from "./FillForm";

const fmt = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export default async function ClientFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { COACH_NAME } = await getBrand();
  const { supabase, user, readOnly } = await requireClientView();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data } = await supabase.from("form_sends").select(SEND_COLS).eq("id", id).eq("client_id", user.id).maybeSingle();
  if (!data) notFound();
  const s = data as SendRow;
  const photos = await signFormPhotos(supabase, [s]);

  return (
    <>
      <Link href="/app/forms" className="small">
        ‹ Forms
      </Link>
      <span className="eyebrow">From {COACH_NAME}</span>
      <h1>{s.title}</h1>
      {s.status === "done" ? (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            Sent {fmt(s.submitted_at ?? s.created_at)}.
          </p>
          <div className="card stack">
            {s.questions.map((q, i) => (
              <div key={q.id} className="qblock">
                <span className="qlabel">
                  {i + 1}. {q.label}
                </span>
                {q.type === "photo" && Array.isArray(s.answers[q.id]) ? (
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    {(s.answers[q.id] as string[]).map((p) =>
                      photos[p] ? (
                        <a key={p} href={photos[p]} target="_blank" rel="noreferrer" className="fphoto">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={photos[p]} alt="" />
                        </a>
                      ) : null,
                    )}
                  </div>
                ) : (
                  <span style={{ whiteSpace: "pre-wrap" }}>{answerText(q, s.answers[q.id])}</span>
                )}
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            {s.questions.length} question{s.questions.length === 1 ? "" : "s"}, about {minutesFor(s.questions)} min{s.due_on ? `. Due ${fmt(s.due_on)}` : ""}. Your answers save as you go.
          </p>
          {s.message ? <p className="alert ok small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s.message}</p> : null}
          {s.intro ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s.intro}</p> : null}
          <FillForm id={s.id} userId={user.id} questions={s.questions} initial={s.answers} photoUrls={photos} readOnly={readOnly} />
        </>
      )}
    </>
  );
}
