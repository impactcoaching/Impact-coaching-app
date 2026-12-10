import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { SendAnswers } from "@/components/forms/SendAnswers";
import { cancelSend, removeFromCheckin, stopRepeat } from "@/app/actions/forms";
import { SEND_COLS, formsNeedSql, signFormPhotos } from "@/lib/forms-server";
import type { SendRow } from "@/lib/forms";

const fmt = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** One client's forms: answers (newest first), waiting, repeats and check-in forms. */
export default async function ClientFormsTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireCoach();
  const { data: c } = await supabase.from("profiles").select("id, full_name").eq("id", id).eq("role", "client").maybeSingle();
  if (!c) notFound();
  const [sendsRes, { data: repeats }, { data: inCheckin }] = await Promise.all([
    supabase.from("form_sends").select(SEND_COLS).eq("client_id", id).order("created_at", { ascending: false }).limit(100),
    supabase.from("form_repeats").select("id, form_id, every_weeks, next_on, forms(title)").eq("client_id", id),
    supabase.from("form_checkin_clients").select("form_id, forms(title)").eq("client_id", id),
  ]);
  const sends = (sendsRes.data ?? []) as SendRow[];
  const done = sends.filter((s) => s.status === "done");
  const open = sends.filter((s) => s.status === "open");
  const photos = await signFormPhotos(supabase, done);
  // Reading them here counts as seen.
  const unseen = done.filter((s) => !s.seen_at).map((s) => s.id);
  if (unseen.length) await supabase.from("form_sends").update({ seen_at: new Date().toISOString() }).in("id", unseen);
  const prevOf = (s: SendRow) => (s.form_id ? done.find((x) => x.form_id === s.form_id && (x.submitted_at ?? "") < (s.submitted_at ?? "")) ?? null : null);
  const title = (f: unknown) => ((Array.isArray(f) ? f[0] : f) as { title?: string } | null)?.title ?? "Form";

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="forms" />
      {formsNeedSql(sendsRes.error) ? <p className="alert small" style={{ margin: 0 }}>Run 0088_custom_forms.sql in Supabase first.</p> : null}
      <div className="row">
        <Link href="/coach/forms" className="btn small">
          Send a form
        </Link>
      </div>

      {open.length || repeats?.length || inCheckin?.length ? (
        <div className="help-list">
          {(inCheckin ?? []).map((x) => (
            <div key={x.form_id} className="help-row">
              <span>
                {title(x.forms)} <small className="muted">· in every check-in</small>
              </span>
              <form action={removeFromCheckin}>
                <input type="hidden" name="form_id" value={x.form_id} />
                <input type="hidden" name="client_id" value={id} />
                <button className="link small danger">Take off</button>
              </form>
            </div>
          ))}
          {(repeats ?? []).map((r) => (
            <div key={r.id} className="help-row">
              <span>
                {title(r.forms)} <small className="muted">· every {r.every_weeks} weeks, next {fmt(r.next_on)}</small>
              </span>
              <form action={stopRepeat}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="client_id" value={id} />
                <button className="link small danger">Stop</button>
              </form>
            </div>
          ))}
          {open.map((s) => (
            <div key={s.id} className="help-row">
              <span>
                {s.title} <small className="muted">· waiting{s.due_on ? `, due ${fmt(s.due_on)}` : ""}{Object.keys(s.answers ?? {}).length ? ", started" : ""}</small>
              </span>
              <form action={cancelSend}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="client_id" value={id} />
                <button className="link small danger">Take back</button>
              </form>
            </div>
          ))}
        </div>
      ) : null}

      {done.length ? (
        done.map((s) => (
          <div key={s.id} id={`f-${s.id}`} className="card stack" style={{ gap: 10 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2>{s.title}</h2>
              {!s.seen_at ? <span className="chip pink">New</span> : null}
            </div>
            <span className="muted small">
              {s.checkin_id ? "With their check-in · " : ""}Answered {fmt(s.submitted_at ?? s.created_at)}
            </span>
            <SendAnswers send={s} photos={photos} prev={prevOf(s)} />
            <Link href={`/coach/messages/${id}`} className="small">
              Reply in messages →
            </Link>
          </div>
        ))
      ) : !open.length ? (
        <p className="muted small" style={{ margin: 0 }}>
          No forms yet.
        </p>
      ) : null}
    </>
  );
}
