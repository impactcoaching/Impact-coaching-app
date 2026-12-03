import type { requireProfile } from "@/lib/auth";
import type { ChatMessage } from "@/components/Chat";
import { loadCoachGroups, type GroupSummary } from "@/lib/groups-server";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

/** The latest messages in a client's conversation, oldest first, with signed links for attachments. */
export async function loadConversation(supabase: Supa, clientId: string): Promise<ChatMessage[]> {
  const { data } = await supabase
    .from("messages")
    .select("id, sender_id, body, attachment_path, attachment_type, created_at, read_at")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []).reverse();
  const paths = rows.map((r) => r.attachment_path).filter((p): p is string => !!p);
  const signed: Record<string, string> = {};
  if (paths.length) {
    const { data: s } = await supabase.storage.from("message-files").createSignedUrls(paths, 3600);
    s?.forEach((d) => d.path && d.signedUrl && (signed[d.path] = d.signedUrl));
  }
  return rows.map((r) => ({
    id: r.id,
    sender_id: r.sender_id,
    body: r.body,
    url: r.attachment_path ? signed[r.attachment_path] ?? null : null,
    attachment_type: r.attachment_type as ChatMessage["attachment_type"],
    created_at: r.created_at,
    read_at: r.read_at,
  }));
}

/** Clients whose conversations show on the coach's Messages page. */
const LISTED = ["active", "paused", "pending", "trial"];

export type CoachInbox = {
  clients: { id: string; full_name: string | null; status: string }[];
  last: Map<string, { sender_id: string; body: string | null; attachment_type: string | null; created_at: string }>;
  unread: Map<string, number>;
  /** Unread 1:1 messages. */
  clientTotal: number;
  /** Group chats, with their unread counts. */
  groups: GroupSummary[];
  groupTotal: number;
  /** Everything unread: 1:1 and groups. */
  total: number;
};

/**
 * The coach's inbox (1:1 conversations and group chats). The Messages pages and the dashboard
 * all use this, so the unread count on the dashboard is always the sum of the "new" chips.
 * Ended or signing-up clients only show when they have something unread, so nothing is ever hidden.
 */
export async function loadCoachInbox(supabase: Supa, coachId: string): Promise<CoachInbox> {
  const [{ data: profiles }, { data: unreadRows }, { data: recent }, groups] = await Promise.all([
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").order("full_name"),
    supabase.from("messages").select("client_id").is("read_at", null).neq("sender_id", coachId).limit(5000),
    supabase.from("messages").select("client_id, sender_id, body, attachment_type, created_at").order("created_at", { ascending: false }).limit(500),
    loadCoachGroups(supabase, coachId),
  ]);
  const unread = new Map<string, number>();
  for (const m of unreadRows ?? []) unread.set(m.client_id, (unread.get(m.client_id) ?? 0) + 1);
  const last: CoachInbox["last"] = new Map();
  for (const m of recent ?? []) if (!last.has(m.client_id)) last.set(m.client_id, m);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const clients = (profiles ?? [])
    .filter((p) => LISTED.includes(String(p.status)) || unread.has(p.id))
    .map((p) => ({ id: p.id, full_name: p.full_name, status: String(p.status) }));
  // Unread messages whose client no longer exists as a client (e.g. the coach's own account) can't be opened, so don't count them.
  for (const id of [...unread.keys()]) if (!byId.has(id)) unread.delete(id);
  const clientTotal = [...unread.values()].reduce((a, b) => a + b, 0);
  const groupTotal = groups.reduce((a, g) => a + g.unread, 0);
  clients.sort((a, b) => (unread.get(b.id) ? 1 : 0) - (unread.get(a.id) ? 1 : 0) || (last.get(b.id)?.created_at ?? "").localeCompare(last.get(a.id)?.created_at ?? ""));
  return { clients, last, unread, clientTotal, groups, groupTotal, total: clientTotal + groupTotal };
}
