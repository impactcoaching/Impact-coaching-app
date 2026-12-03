import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadCoachInbox } from "@/lib/messages-server";
import { MessagesTabs } from "@/components/MessagesTabs";

export default async function CoachMessages() {
  const { supabase, user } = await requireCoach();
  const { clients: list, last, unread, total, clientTotal, groupTotal } = await loadCoachInbox(supabase, user.id);
  return (
    <>
      <span className="eyebrow">Messages</span>
      <h1>
        Messages<span>{total || "no"} unread</span>
      </h1>
      <MessagesTabs active="clients" clients={clientTotal} groups={groupTotal} />
      <div className="card">
        {!list.length ? <p className="muted" style={{ margin: 0 }}>No clients yet.</p> : null}
        {list.map((c) => {
          const m = last.get(c.id);
          const n = unread.get(c.id) ?? 0;
          return (
            <Link key={c.id} href={`/coach/messages/${c.id}`} className="convo">
              <span style={{ minWidth: 0 }}>
                <b>{c.full_name || "Client"}</b>
                {c.status === "trial" ? <span className="chip" style={{ marginLeft: 6 }}>Trial</span> : c.status === "ended" ? <span className="chip" style={{ marginLeft: 6 }}>Ended</span> : null}
                <small className="muted">
                  {m ? `${m.sender_id === user.id ? "You: " : ""}${m.body ?? (m.attachment_type === "video" ? "Video" : "Photo")}` : "No messages yet"}
                </small>
              </span>
              {n ? <span className="chip pink">{n} new</span> : null}
            </Link>
          );
        })}
      </div>
    </>
  );
}
