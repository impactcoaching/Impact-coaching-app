import type { requireProfile } from "@/lib/auth";
import { loadPickClients } from "@/lib/groups-pick";
import type { ZonedClient } from "@/components/scheduled/ScheduleForm";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

export type Scheduled = {
  id: string;
  client_ids: string[];
  group_id: string | null;
  body: string;
  send_on: string;
  send_time: string;
  zone: string | null;
  email: boolean;
  status: "scheduled" | "sent" | "cancelled";
  sent_at: string | null;
};

const COLS = "id, client_ids, group_id, body, send_on, send_time, zone, email, status, sent_at";

/** Clients a message can go to, with their time zones. */
export async function loadScheduleClients(supabase: Supa): Promise<ZonedClient[]> {
  const [clients, { data: zones }] = await Promise.all([
    loadPickClients(supabase),
    supabase.from("profiles").select("id, time_zone").eq("role", "client").in("status", ["active", "paused", "pending", "trial"]),
  ]);
  const tz = new Map((zones ?? []).map((z) => [z.id as string, (z.time_zone as string | null) ?? null]));
  return clients.map((c) => ({ ...c, tz: tz.get(c.id) ?? null }));
}

/** Waiting messages (soonest first) and the last 20 sent. ready is false before 0087 is run. */
export async function loadScheduled(supabase: Supa) {
  const [waiting, sent] = await Promise.all([
    supabase.from("scheduled_messages").select(COLS).eq("status", "scheduled").order("send_on").order("send_time").limit(200),
    supabase.from("scheduled_messages").select(COLS).eq("status", "sent").order("sent_at", { ascending: false }).limit(20),
  ]);
  return { ready: !waiting.error, waiting: (waiting.data ?? []) as Scheduled[], sent: (sent.data ?? []) as Scheduled[] };
}

export async function loadOneScheduled(supabase: Supa, id: string) {
  const { data } = await supabase.from("scheduled_messages").select(COLS).eq("id", id).maybeSingle();
  return (data as Scheduled | null) ?? null;
}

/** "Sophie R." / "Sophie, Emma and 3 more" / "Group: Prep team". */
export function recipients(s: Scheduled, names: Map<string, string>, groups: Map<string, string>) {
  if (s.group_id) return `Group: ${groups.get(s.group_id) ?? "deleted group"}`;
  const n = s.client_ids.map((id) => names.get(id)).filter(Boolean) as string[];
  if (!n.length) return "No one";
  if (n.length === 1) return n[0];
  const first = n.map((x) => x.split(" ")[0]);
  return n.length <= 3 ? `${first.slice(0, -1).join(", ")} and ${first[first.length - 1]}` : `${first.slice(0, 2).join(", ")} and ${n.length - 2} more`;
}
