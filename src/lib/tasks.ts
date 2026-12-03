import { cookies } from "next/headers";
import type { requireProfile } from "@/lib/auth";
import { todayIn } from "@/lib/nutrition";
import { addDays, REPEATS, type Repeat, type Task } from "@/lib/tasks-shared";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

export const TZ_COOKIE = "ic-tz";

/** The coach's time zone: the device's (set by the Tasks screens), then their profile, then London. */
export async function coachZone(profileTz: string | null) {
  const c = (await cookies()).get(TZ_COOKIE)?.value;
  if (c) {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: c });
      return c;
    } catch {}
  }
  return profileTz || "Europe/London";
}

export async function coachToday(profileTz: string | null) {
  return todayIn(await coachZone(profileTz));
}

const COLS = "id, client_id, title, note, due_on, repeat, done_at, created_at, client:profiles!coach_tasks_client_id_fkey(full_name)";

type Row = Omit<Task, "client_name"> & { client: { full_name: string | null } | { full_name: string | null }[] | null };
const shape = (r: Row): Task => {
  const c = Array.isArray(r.client) ? r.client[0] : r.client;
  const { client: _c, ...rest } = r;
  void _c;
  return { ...rest, repeat: (REPEATS.some((x) => x.value === r.repeat) ? r.repeat : "none") as Repeat, client_name: c?.full_name ?? null };
};

/** Open tasks (all, or one client's), soonest first, undated last. Empty before 0064 is run. */
export async function loadOpenTasks(supabase: Supa, clientId?: string) {
  let q = supabase.from("coach_tasks").select(COLS).is("done_at", null);
  if (clientId) q = q.eq("client_id", clientId);
  const { data, error } = await q.order("due_on", { ascending: true, nullsFirst: false }).order("created_at", { ascending: true }).limit(300);
  return { tasks: ((data ?? []) as unknown as Row[]).map(shape), ready: !error };
}

/** Recently ticked off, newest first. */
export async function loadDoneTasks(supabase: Supa, today: string, clientId?: string) {
  let q = supabase.from("coach_tasks").select(COLS).not("done_at", "is", null).gte("done_at", `${addDays(today, -14)}T00:00:00Z`);
  if (clientId) q = q.eq("client_id", clientId);
  const { data } = await q.order("done_at", { ascending: false }).limit(50);
  return ((data ?? []) as unknown as Row[]).map(shape);
}
