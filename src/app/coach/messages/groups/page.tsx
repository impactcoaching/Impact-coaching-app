import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadCoachInbox } from "@/lib/messages-server";
import { loadPickClients } from "@/lib/groups-pick";
import { createGroup } from "@/app/actions/groups";
import { MessagesTabs } from "@/components/MessagesTabs";
import { MemberPicker } from "@/components/MemberPicker";
import { Fold } from "@/components/Fold";

const ERRORS: Record<string, string> = { name: "Give the group a name.", save: "That didn't save. If it keeps happening, run 0069_group_chats.sql in Supabase." };

/** The coach's group chats, and making a new one. */
export default async function CoachGroups({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { supabase, user } = await requireCoach();
  const sp = await searchParams;
  const [{ groups, clientTotal, groupTotal, total }, clients, probe] = await Promise.all([
    loadCoachInbox(supabase, user.id),
    loadPickClients(supabase),
    supabase.from("chat_groups").select("id", { head: true, count: "exact" }),
  ]);
  const names = new Map(clients.map((c) => [c.id, c.name.split(" ")[0]]));
  return (
    <>
      <span className="eyebrow">Messages</span>
      <h1>
        Messages<span>{total || "no"} unread</span>
      </h1>
      <MessagesTabs active="groups" clients={clientTotal} groups={groupTotal} />
      {probe.error ? <p className="alert small" style={{ margin: 0 }}>Run 0069_group_chats.sql in Supabase to turn on group chats.</p> : null}
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.err] ?? ERRORS.save}</p> : null}
      <div className="card">
        {!groups.length ? <p className="muted" style={{ margin: 0 }}>No groups yet.</p> : null}
        {groups.map((g) => (
          <Link key={g.id} href={`/coach/messages/groups/${g.id}`} className="convo">
            <span style={{ minWidth: 0 }}>
              <b>{g.name}</b>
              <small className="muted">
                {g.members} member{g.members === 1 ? "" : "s"}
                {g.who_can_post === "coach" ? " · only you post" : ""}
                {g.last ? ` · ${g.last.sender_id === user.id ? "You" : names.get(g.last.sender_id) ?? "Someone"}: ${g.last.body ?? (g.last.attachment_type === "video" ? "Video" : "Photo")}` : ""}
              </small>
            </span>
            {g.unread ? <span className="chip pink">{g.unread} new</span> : null}
          </Link>
        ))}
      </div>
      <Fold id="new-group" title="New group" open={!groups.length && !probe.error}>
        <form action={createGroup} className="stack" style={{ gap: 12 }}>
          <label className="stack" style={{ gap: 4 }}>
            <b className="small">Name</b>
            <input name="name" maxLength={60} required placeholder="e.g. Prep team 2027" />
          </label>
          <div className="stack" style={{ gap: 6 }}>
            <b className="small">Who&apos;s in it</b>
            <MemberPicker clients={clients} />
          </div>
          <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>Who can post</legend>
            <div className="choices tight">
              <label className="choice">
                <input type="radio" name="who_can_post" value="all" defaultChecked />
                Everyone
              </label>
              <label className="choice">
                <input type="radio" name="who_can_post" value="coach" />
                Only me
                <small>Announcements</small>
              </label>
            </div>
          </fieldset>
          <label className="row small" style={{ gap: 8, flexWrap: "nowrap", alignItems: "flex-start" }}>
            <input type="checkbox" name="auto_add" style={{ width: 18, height: 18, accentColor: "var(--pink)" }} />
            Add new coaching clients to this group automatically
          </label>
          <p className="small muted" style={{ margin: 0 }}>
            Members see each other&apos;s first names and what&apos;s posted here. Nothing else. No alerts: new posts show as counts.
          </p>
          <button className="btn primary">Make group</button>
        </form>
      </Fold>
    </>
  );
}
