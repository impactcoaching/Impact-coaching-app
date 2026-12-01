import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { PLAN_LABEL, STATUS_LABEL, helpPlanFor, replyByDate, shortDate, topicLabel } from "@/lib/help";
import { addSavedReply, deleteSavedReply, setSupportStatus } from "@/app/actions/support";
import { ReplyBox } from "./ReplyBox";

type Req = { id: string; topic: string; subject: string; status: string; created_at: string; updated_at: string; client_id: string; profiles: { full_name: string | null; status: string; country: string | null } | null };

const when = (s: string) => new Date(s).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const ORDER: Record<string, number> = { open: 0, answered: 1, closed: 2 };

/** Support requests from self-guided and trial clients (0049). Due dates count 2 UK working days; nothing pings Adam in real time. */
export default async function SupportPage({ searchParams }: { searchParams: Promise<{ id?: string; sent?: string; error?: string; show?: string; saved?: string; saved_error?: string }> }) {
  const { supabase, user } = await requireCoach();
  const sp = await searchParams;
  const { data, error } = await supabase
    .from("support_requests")
    .select("id, topic, subject, status, created_at, updated_at, client_id, profiles(full_name, status, country)")
    .order("updated_at", { ascending: false })
    .limit(200);
  const noSql = !!error;
  const all = ((data ?? []) as unknown as Req[]).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.status === "open" ? +new Date(a.updated_at) - +new Date(b.updated_at) : 0));
  const showClosed = sp.show === "all";
  const list = showClosed ? all : all.filter((r) => r.status !== "closed");
  const open = all.filter((r) => r.status === "open").length;
  const sel = all.find((r) => r.id === sp.id) ?? (sp.id ? null : list.find((r) => r.status === "open") ?? null);
  const [{ data: msgs }, { data: saved }] = await Promise.all([
    sel ? supabase.from("support_messages").select("id, sender_id, body, created_at").eq("request_id", sel.id).order("created_at") : Promise.resolve({ data: [] }),
    supabase.from("support_saved_replies").select("id, title, body").order("title"),
  ]);
  const name = (r: Req) => r.profiles?.full_name || "Client";
  return (
    <>
      <span className="eyebrow">Support</span>
      <h1>
        Support<span>{open ? `${open} waiting for you` : "all caught up"}</span>
      </h1>
      <div className="row" style={{ gap: 8 }}>
        <div className="seg">
          <Link href="/coach/support" className={showClosed ? "" : "on"}>
            To do
          </Link>
          <Link href="/coach/support?show=all" className={showClosed ? "on" : ""}>
            All
          </Link>
        </div>
        <Link href="/coach/support/articles" className="btn small">
          Help articles
        </Link>
      </div>
      {noSql ? <p className="alert small" style={{ margin: 0 }}>This needs a quick database update first: run 0049_support.sql in Supabase.</p> : null}
      <div className="sup-grid">
        <div className="help-list">
          {list.length ? (
            list.map((r) => (
              <Link key={r.id} href={`/coach/support?id=${r.id}${showClosed ? "&show=all" : ""}`} aria-current={sel?.id === r.id ? "true" : undefined}>
                <span>
                  {name(r)}
                  <small>
                    {topicLabel(r.topic)} · {r.subject}
                  </small>
                </span>
                {r.status === "open" ? <span className="chip warn">Due {shortDate(replyByDate(r.updated_at))}</span> : <span className={`chip${r.status === "answered" ? " pink" : ""}`}>{STATUS_LABEL[r.status]}</span>}
              </Link>
            ))
          ) : (
            <p className="muted small" style={{ margin: 0, padding: 14 }}>
              {noSql ? "Nothing to show yet." : "Nothing waiting. Clients see the help centre first, so most questions never get here."}
            </p>
          )}
        </div>
        {sel ? (
          <div className="card stack" style={{ gap: 12 }}>
            <div>
              <span className="eyebrow">
                {topicLabel(sel.topic)} · {PLAN_LABEL[helpPlanFor(sel.profiles?.status ?? "")]}
              </span>
              <h2 style={{ margin: "4px 0" }}>{sel.subject}</h2>
              <span className="muted small">
                <Link href={`/coach/clients/${sel.client_id}`}>{name(sel)}</Link>
                {sel.profiles?.country ? ` · ${sel.profiles.country}` : ""} · {sel.status === "open" ? `reply due ${shortDate(replyByDate(sel.updated_at))}` : STATUS_LABEL[sel.status].toLowerCase()}
              </span>
            </div>
            {(msgs ?? []).map((m) => (
              <div key={m.id} className={`sup-bubble${m.sender_id === user.id ? " adam" : " me"}`}>
                <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
                <small>
                  {m.sender_id === user.id ? "You" : name(sel)} · {when(m.created_at)}
                </small>
              </div>
            ))}
            {sp.sent ? <p className="alert ok small" style={{ margin: 0 }}>Sent. It&apos;s in their app, and emailed to them.</p> : null}
            {sp.error ? <p className="alert error small" style={{ margin: 0 }}>That didn&apos;t send. Please try again.</p> : null}
            <ReplyBox requestId={sel.id} first={(sel.profiles?.full_name ?? "").split(" ")[0] || "there"} saved={(saved ?? []) as { id: string; title: string; body: string }[]} />
            <form action={setSupportStatus}>
              <input type="hidden" name="request_id" value={sel.id} />
              <input type="hidden" name="status" value={sel.status === "closed" ? "open" : "closed"} />
              <button className="link small">{sel.status === "closed" ? "Reopen" : "Close without replying"}</button>
            </form>
          </div>
        ) : null}
      </div>

      <details className="card" id="saved" open={!!sp.saved || !!sp.saved_error}>
        <summary style={{ fontWeight: 700, cursor: "pointer" }}>Saved replies ({saved?.length ?? 0})</summary>
        <div className="stack" style={{ gap: 10, marginTop: 12 }}>
          {(saved ?? []).map((s) => (
            <form key={s.id} action={deleteSavedReply} className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <input type="hidden" name="id" value={s.id} />
              <span className="small" style={{ flex: 1 }}>
                <b>{s.title}</b>
                <br />
                <span className="muted">{s.body}</span>
              </span>
              <button className="link small danger">Delete</button>
            </form>
          ))}
          {sp.saved_error ? <p className="alert error small" style={{ margin: 0 }}>Please fill in both boxes.</p> : null}
          <form action={addSavedReply} className="stack" style={{ gap: 8 }}>
            <input name="title" maxLength={80} placeholder="Name, e.g. Camera on iPhone" aria-label="Saved reply name" required />
            <textarea name="body" rows={3} maxLength={4000} placeholder="The reply. 'Hi name,' and your sign-off are added for you." aria-label="Saved reply text" required />
            <button className="btn small">Add saved reply</button>
          </form>
        </div>
      </details>
    </>
  );
}
