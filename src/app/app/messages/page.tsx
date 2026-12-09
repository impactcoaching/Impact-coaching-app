import { requireClientView } from "@/lib/auth";
import { loadConversation } from "@/lib/messages-server";
import Link from "next/link";
import { Chat } from "@/components/Chat";
import { getBrand } from "@/lib/brand-server";
import { loadClientGroups, loadGroupPeople } from "@/lib/groups-server";

export default async function MessagesPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, mode, readOnly } = await requireClientView();
  if (mode === "me")
    return (
      <>
        <span className="eyebrow">Messages</span>
        <h1>Messages</h1>
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            This is where clients message you. Your own conversations are in the coach app. <Link href="/coach/messages">Open messages ›</Link>
          </p>
        </div>
      </>
    );
  const [messages, groups] = await Promise.all([loadConversation(supabase, user.id), loadClientGroups(supabase, user.id)]);
  // First names for the preview lines (only people in the same group).
  const people = await Promise.all(groups.map((g) => (g.last && g.last.sender_id !== user.id ? loadGroupPeople(supabase, g.id) : Promise.resolve([]))));
  const nameOf = (i: number, id: string) => {
    const p = people[i].find((x) => x.id === id);
    return p?.is_coach ? COACH_NAME : p?.first_name ?? "Someone";
  };
  return (
    <>
      <span className="eyebrow">Messages</span>
      {groups.length ? (
        <div className="card">
          <span className="eyebrow">Your groups</span>
          {groups.map((g, i) => (
            <Link key={g.id} href={`/app/messages/groups/${g.id}`} className="convo">
              <span style={{ minWidth: 0 }}>
                <b>{g.name}</b>
                <small className="muted">
                  {g.last ? `${g.last.sender_id === user.id ? "You" : nameOf(i, g.last.sender_id)}: ${g.last.body ?? (g.last.attachment_type === "video" ? "Video" : "Photo")}` : "No posts yet"}
                </small>
              </span>
              {g.unread ? <span className="chip pink">{g.unread} new</span> : null}
            </Link>
          ))}
        </div>
      ) : null}
      <h1>
        {COACH_NAME}<span>your coach</span>
      </h1>
      <Chat clientId={user.id} meId={user.id} otherName={`${COACH_NAME}`} messages={messages} readOnly={readOnly} />
    </>
  );
}
