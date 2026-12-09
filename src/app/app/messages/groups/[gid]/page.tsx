import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { loadGroupPeople, loadGroupPosts } from "@/lib/groups-server";
import { leaveGroup } from "@/app/actions/groups";
import { GroupChat } from "@/components/GroupChat";
import { getBrand } from "@/lib/brand-server";

/** A group chat, as a client sees it. */
export default async function ClientGroup({ params }: { params: Promise<{ gid: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { gid } = await params;
  const { supabase, user, mode, readOnly } = await requireClientView();
  if (mode === "me") notFound();
  const { data: me } = await supabase.from("chat_group_members").select("muted").eq("group_id", gid).eq("client_id", user.id).maybeSingle();
  const { data: g } = await supabase.from("chat_groups").select("id, name, who_can_post").eq("id", gid).maybeSingle();
  if (!me || !g) notFound();
  const [posts, people] = await Promise.all([loadGroupPosts(supabase, gid), loadGroupPeople(supabase, gid)]);
  const members = people.filter((p) => p.is_member && p.id !== user.id).map((p) => p.first_name);
  const canPost = g.who_can_post === "all" && !me.muted;
  return (
    <>
      <Link href="/app/messages" className="small">
        ← Messages
      </Link>
      <h1>
        {g.name}
        <span>
          {["You", ...members.slice(0, 5)].join(", ")}
          {members.length > 5 ? ` and ${members.length - 5} more` : ""}, {COACH_NAME}
        </span>
      </h1>
      {me.muted ? (
        <p className="alert small" style={{ margin: 0 }}>
          {COACH_NAME} has paused posting for you in this group. You can still read it.
        </p>
      ) : g.who_can_post === "coach" ? (
        <p className="small muted" style={{ margin: 0 }}>
          Only {COACH_NAME} posts in this group.
        </p>
      ) : null}
      <GroupChat groupId={gid} meId={user.id} coach={false} coachName={COACH_NAME} people={people} posts={posts} canPost={canPost} readOnly={readOnly} />
      {!readOnly ? (
        <details>
          <summary className="small muted">Leave this group</summary>
          <form action={leaveGroup} className="row" style={{ gap: 8, marginTop: 8 }}>
            <input type="hidden" name="id" value={gid} />
            <span className="small">You&apos;ll stop seeing it. {COACH_NAME} can add you back.</span>
            <button className="btn small">Leave</button>
          </form>
        </details>
      ) : null}
      <p className="small muted" style={{ margin: 0 }}>
        Everyone in this group sees what&apos;s posted here. Messages to {COACH_NAME} on their own stay private.
      </p>
    </>
  );
}
