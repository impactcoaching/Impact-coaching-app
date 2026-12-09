import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { STATUS_LABEL, niceDate, replyByDate, topicLabel } from "@/lib/help";
import { closeOwnRequest, sendSupportFollowUp } from "@/app/actions/support";
import { getBrand } from "@/lib/brand-server";

const when = (s: string, tz: string | null) =>
  new Date(s).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz || "Europe/London" });

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string; closed?: string; error?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, user, profile, mode } = await requireClientView();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: req } = await supabase.from("support_requests").select("id, topic, subject, status, created_at, updated_at").eq("id", id).eq("client_id", user.id).maybeSingle();
  if (!req) notFound();
  const { data: msgs } = await supabase.from("support_messages").select("id, sender_id, body, created_at").eq("request_id", id).order("created_at");
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const due = replyByDate(req.updated_at, profile.time_zone || "Europe/London");
  const canWrite = mode === "client";
  return (
    <>
      <Link href="/app/help/requests" className="small">
        ← My requests
      </Link>
      {sp.sent ? (
        <div className="card stack" style={{ gap: 6 }}>
          <span className="eyebrow">Sent</span>
          <h2 style={{ margin: 0 }}>Got it, {first}</h2>
          <p className="small" style={{ margin: 0 }}>
            I&apos;ll reply by {niceDate(due)}, usually sooner. You&apos;ll get an email when I do, and it&apos;ll be here too.
          </p>
        </div>
      ) : null}
      <span className="eyebrow">
        {topicLabel(req.topic)} · {STATUS_LABEL[req.status] ?? req.status}
      </span>
      <h1 style={{ fontSize: 30 }}>{req.subject}</h1>
      <div className="stack" style={{ gap: 10 }}>
        {(msgs ?? []).map((m) => {
          const mine = m.sender_id === user.id;
          return (
            <div key={m.id} className={`sup-bubble${mine ? " me" : " adam"}`}>
              <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
              <small>
                {mine ? "You" : `${COACH_NAME}`} · {when(m.created_at, profile.time_zone)}
              </small>
            </div>
          );
        })}
      </div>
      {req.status === "open" && !sp.sent ? <p className="muted small" style={{ margin: 0 }}>Waiting for {COACH_NAME}. Reply due by {niceDate(due)}.</p> : null}
      {sp.closed ? <p className="alert ok small" style={{ margin: 0 }}>Marked as sorted. Thanks!</p> : null}
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>That didn&apos;t send. Please try again.</p> : null}
      {canWrite ? (
        <>
          {req.status === "answered" ? (
            <form action={closeOwnRequest} className="card row" style={{ justifyContent: "space-between" }}>
              <input type="hidden" name="request_id" value={req.id} />
              <span className="small">All sorted?</span>
              <button className="btn small primary">Yes, thanks</button>
            </form>
          ) : null}
          <details className="card" open={req.status === "open" ? false : undefined}>
            <summary className="small" style={{ fontWeight: 700, cursor: "pointer" }}>
              {req.status === "closed" ? "Something else on this? Reply" : "Add to this"}
            </summary>
            <form action={sendSupportFollowUp} className="stack" style={{ gap: 8, marginTop: 10 }}>
              <input type="hidden" name="request_id" value={req.id} />
              <textarea name="body" rows={4} maxLength={4000} required aria-label="Your reply" />
              <button className="btn primary block">Send</button>
            </form>
          </details>
        </>
      ) : null}
    </>
  );
}
