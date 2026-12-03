import type { requireProfile } from "@/lib/auth";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

export type GroupPost = {
  id: string;
  sender_id: string;
  body: string | null;
  url: string | null;
  attachment_type: "image" | "video" | null;
  created_at: string;
};

export type GroupPerson = { id: string; first_name: string; is_coach: boolean; is_member: boolean };

export type GroupSummary = {
  id: string;
  name: string;
  who_can_post: "all" | "coach";
  auto_add: boolean;
  members: number;
  last: { sender_id: string; body: string | null; attachment_type: string | null; created_at: string } | null;
  unread: number;
};

/** The latest posts in a group, oldest first, with signed links for photos and videos. */
export async function loadGroupPosts(supabase: Supa, groupId: string): Promise<GroupPost[]> {
  const { data } = await supabase
    .from("group_messages")
    .select("id, sender_id, body, attachment_path, attachment_type, created_at")
    .eq("group_id", groupId)
    .order("created_at", { ascending: false })
    .limit(150);
  const rows = (data ?? []).reverse();
  const paths = rows.map((r) => r.attachment_path).filter((p): p is string => !!p);
  const signed: Record<string, string> = {};
  if (paths.length) {
    const { data: s } = await supabase.storage.from("group-files").createSignedUrls(paths, 3600);
    s?.forEach((d) => d.path && d.signedUrl && (signed[d.path] = d.signedUrl));
  }
  return rows.map((r) => ({
    id: r.id,
    sender_id: r.sender_id,
    body: r.body,
    url: r.attachment_path ? signed[r.attachment_path] ?? null : null,
    attachment_type: r.attachment_type as GroupPost["attachment_type"],
    created_at: r.created_at,
  }));
}

/** First names of the people in a group (and anyone who has posted in it). */
export async function loadGroupPeople(supabase: Supa, groupId: string): Promise<GroupPerson[]> {
  const { data } = await supabase.rpc("group_people", { g: groupId });
  return (data ?? []) as GroupPerson[];
}

async function summarise(
  supabase: Supa,
  groups: { id: string; name: string; who_can_post: string; auto_add: boolean }[],
  readAt: (id: string) => string,
  meId: string,
  memberCounts: Map<string, number>,
): Promise<GroupSummary[]> {
  const out = await Promise.all(
    groups.map(async (g) => {
      const [{ data: last }, { count }] = await Promise.all([
        supabase.from("group_messages").select("sender_id, body, attachment_type, created_at").eq("group_id", g.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("group_messages").select("id", { count: "exact", head: true }).eq("group_id", g.id).neq("sender_id", meId).gt("created_at", readAt(g.id)),
      ]);
      return {
        id: g.id,
        name: g.name,
        who_can_post: (g.who_can_post === "coach" ? "coach" : "all") as GroupSummary["who_can_post"],
        auto_add: g.auto_add,
        members: memberCounts.get(g.id) ?? 0,
        last: last ?? null,
        unread: count ?? 0,
      };
    }),
  );
  // Unread first, then the most recently active.
  return out.sort((a, b) => (b.unread ? 1 : 0) - (a.unread ? 1 : 0) || (b.last?.created_at ?? "").localeCompare(a.last?.created_at ?? ""));
}

/** Every group, for the coach. Empty (not an error) if the group chat tables aren't there yet. */
export async function loadCoachGroups(supabase: Supa, coachId: string): Promise<GroupSummary[]> {
  const [{ data: groups, error }, { data: members }] = await Promise.all([
    supabase.from("chat_groups").select("id, name, who_can_post, auto_add, coach_read_at").order("created_at"),
    supabase.from("chat_group_members").select("group_id").limit(5000),
  ]);
  if (error || !groups?.length) return [];
  const counts = new Map<string, number>();
  for (const m of members ?? []) counts.set(m.group_id, (counts.get(m.group_id) ?? 0) + 1);
  const read = new Map(groups.map((g) => [g.id, g.coach_read_at as string]));
  return summarise(supabase, groups, (id) => read.get(id) ?? new Date().toISOString(), coachId, counts);
}

/** The groups a client is in, with their own unread counts. */
export async function loadClientGroups(supabase: Supa, clientId: string): Promise<GroupSummary[]> {
  const { data: mine, error } = await supabase.from("chat_group_members").select("group_id, last_read_at").eq("client_id", clientId);
  if (error || !mine?.length) return [];
  const ids = mine.map((m) => m.group_id);
  const { data: groups } = await supabase.from("chat_groups").select("id, name, who_can_post, auto_add").in("id", ids).order("created_at");
  const read = new Map(mine.map((m) => [m.group_id, m.last_read_at as string]));
  return summarise(supabase, groups ?? [], (id) => read.get(id) ?? new Date().toISOString(), clientId, new Map());
}

/** "Sophie: Leg day done" style preview line. */
export function previewLine(last: GroupSummary["last"], meId: string, names: Map<string, string>) {
  if (!last) return "No posts yet";
  const who = last.sender_id === meId ? "You" : names.get(last.sender_id) ?? "Someone";
  return `${who}: ${last.body ?? (last.attachment_type === "video" ? "Video" : "Photo")}`;
}
