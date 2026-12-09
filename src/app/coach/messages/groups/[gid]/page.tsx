import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { loadGroupPeople, loadGroupPosts } from "@/lib/groups-server";
import { loadPickClients } from "@/lib/groups-pick";
import { addMembers, deleteGroup, removeMember, setMemberMuted, updateGroup } from "@/app/actions/groups";
import { GroupChat } from "@/components/GroupChat";
import { MemberPicker } from "@/components/MemberPicker";
import { SaveButton } from "@/components/SaveButton";
import { getBrand } from "@/lib/brand-server";

/** One group: the chat, its members (mute, remove, add) and its settings. */
export default async function CoachGroup({ params, searchParams }: { params: Promise<{ gid: string }>; searchParams: Promise<{ err?: string; del?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { gid } = await params;
  const sp = await searchParams;
  const { supabase, user } = await requireCoach();
  const { data: g } = await supabase.from("chat_groups").select("id, name, who_can_post, auto_add").eq("id", gid).maybeSingle();
  if (!g) notFound();
  const [{ data: members }, posts, people, clients] = await Promise.all([
    supabase.from("chat_group_members").select("client_id, muted").eq("group_id", gid),
    loadGroupPosts(supabase, gid),
    loadGroupPeople(supabase, gid),
    loadPickClients(supabase),
  ]);
  const name = new Map(people.map((p) => [p.id, p.first_name]));
  const full = new Map(clients.map((c) => [c.id, c.name]));
  const inGroup = new Set((members ?? []).map((m) => m.client_id));
  const others = clients.filter((c) => !inGroup.has(c.id));
  const list = (members ?? []).map((m) => ({ ...m, name: full.get(m.client_id) ?? name.get(m.client_id) ?? "Client" })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Link href="/coach/messages/groups" className="small">
        ← All groups
      </Link>
      <span className="eyebrow">{g.who_can_post === "coach" ? "Group · only you post" : "Group"}</span>
      <h1>
        {g.name}
        <span>
          {list.length} member{list.length === 1 ? "" : "s"}
        </span>
      </h1>
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>Give the group a name.</p> : null}
      <div className="group-layout">
        <div className="card">
          <GroupChat groupId={gid} meId={user.id} coach coachName={COACH_NAME} people={people} posts={posts} canPost />
        </div>
        <div className="stack" style={{ gap: 12 }}>
          <div className="card stack" style={{ gap: 4 }}>
            <h3 style={{ margin: "0 0 6px" }}>Members</h3>
            {!list.length ? <p className="muted small" style={{ margin: 0 }}>Nobody yet. Add people below.</p> : null}
            {list.map((m) => (
              <div key={m.client_id} className="convo" style={{ padding: "8px 0" }}>
                <span>
                  <b>
                    {m.name} {m.muted ? <span className="chip warn">Muted</span> : null}
                  </b>
                </span>
                <span className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
                  <form action={setMemberMuted}>
                    <input type="hidden" name="id" value={gid} />
                    <input type="hidden" name="client_id" value={m.client_id} />
                    <input type="hidden" name="muted" value={m.muted ? "0" : "1"} />
                    <button className="btn small">{m.muted ? "Unmute" : "Mute"}</button>
                  </form>
                  <form action={removeMember}>
                    <input type="hidden" name="id" value={gid} />
                    <input type="hidden" name="client_id" value={m.client_id} />
                    <button className="btn small">Remove</button>
                  </form>
                </span>
              </div>
            ))}
            <p className="small muted" style={{ margin: "6px 0 0" }}>Muted: they can read but not post. Removed: the group goes from their app.</p>
          </div>
          {others.length ? (
            <details className="card">
              <summary>
                <b>Add people</b>
              </summary>
              <form action={addMembers} className="stack" style={{ gap: 10, marginTop: 10 }}>
                <input type="hidden" name="id" value={gid} />
                <MemberPicker clients={others} />
                <button className="btn primary">Add</button>
              </form>
            </details>
          ) : null}
          <form action={updateGroup} className="card stack" style={{ gap: 10 }}>
            <h3 style={{ margin: 0 }}>Settings</h3>
            <input type="hidden" name="id" value={gid} />
            <label className="stack" style={{ gap: 4 }}>
              <b className="small">Name</b>
              <input name="name" maxLength={60} required defaultValue={g.name} />
            </label>
            <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
              <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>Who can post</legend>
              <div className="choices tight">
                <label className="choice">
                  <input type="radio" name="who_can_post" value="all" defaultChecked={g.who_can_post !== "coach"} />
                  Everyone
                </label>
                <label className="choice">
                  <input type="radio" name="who_can_post" value="coach" defaultChecked={g.who_can_post === "coach"} />
                  Only me
                </label>
              </div>
            </fieldset>
            <label className="row small" style={{ gap: 8, flexWrap: "nowrap", alignItems: "flex-start" }}>
              <input type="checkbox" name="auto_add" defaultChecked={g.auto_add} style={{ width: 18, height: 18, accentColor: "var(--pink)" }} />
              Add new coaching clients automatically
            </label>
            <SaveButton />
          </form>
          <details className="card">
            <summary className="small muted">Delete this group</summary>
            <form action={deleteGroup} className="stack" style={{ gap: 8, marginTop: 10 }}>
              <input type="hidden" name="id" value={gid} />
              <p className="small" style={{ margin: 0 }}>Deletes the group and every post and photo in it, for everyone. This can&apos;t be undone.</p>
              <button className="btn small">Yes, delete the group</button>
            </form>
          </details>
        </div>
      </div>
    </>
  );
}
