"use server";

import { DIVISIONS, FEDERATIONS } from "@/lib/options";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { addDays, isDate, todayIn } from "@/lib/nutrition";
import type { PrepTask } from "@/lib/stage";
import { seedPrepTasks } from "@/lib/stage-server";
import { getBrand } from "@/lib/brand-server";

type Result = { error?: string; ok?: string };
const uuid = z.string().uuid();
const date = z.string().refine((d) => isDate(d), "Bad date");
const inFolder = (path: string, clientId: string) => path.startsWith(`${clientId}/`) && !path.includes("..");

function refreshClient(clientId?: string) {
  revalidatePath("/app");
  revalidatePath("/app/train");
  revalidatePath("/app/posing");
  revalidatePath("/app/prep");
  revalidatePath("/app/holiday");
  if (clientId) revalidatePath(`/coach/clients/${clientId}/stage`);
}

/* ================= posing (client) ================= */

export async function logPosing(input: { date: string; minutes: number }): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = z.object({ date, minutes: z.number().int().min(1).max(240) }).safeParse(input);
  if (!p.success) return { error: "Minutes should be between 1 and 240." };
  const { error } = await supabase.from("posing_logs").insert({ client_id: user.id, log_date: p.data.date, minutes: p.data.minutes });
  if (error) return { error: "Couldn't save that session. Please try again." };
  refreshClient(user.id);
  return { ok: "Session logged" };
}

export async function deletePosingLog(id: string): Promise<Result> {
  const { supabase, user } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Couldn't find that session." };
  await supabase.from("posing_logs").delete().eq("id", id).eq("client_id", user.id);
  refreshClient(user.id);
  return {};
}

export async function sendPosingRound(input: { video_path: string; note: string }): Promise<Result> {
  const { COACH_NAME } = await getBrand();
  const { supabase, user } = await requireProfile();
  const p = z.object({ video_path: z.string().min(3).max(300), note: z.string().trim().max(1000) }).safeParse(input);
  if (!p.success || !inFolder(p.data.video_path, user.id)) return { error: "That video didn't upload properly. Please try again." };
  const { error } = await supabase.from("posing_rounds").insert({ client_id: user.id, video_path: p.data.video_path, client_note: p.data.note || null });
  if (error) return { error: "Couldn't send your posing round. Please try again." };
  refreshClient(user.id);
  revalidatePath("/coach/checkins");
  return { ok: `Sent to ${COACH_NAME}` };
}

/* ================= posing (Adam) ================= */

const optInt = (min: number, max: number) =>
  z.preprocess((v) => {
    const s = String(v ?? "").trim();
    return s === "" ? null : Number(s);
  }, z.number().int().min(min).max(max).nullable());

export async function savePosingSettings(_prev: Result | null, form: FormData): Promise<Result> {
  const { supabase } = await requireCoach();
  const p = z
    .object({ client_id: uuid, posing_sessions: optInt(1, 14), posing_minutes: optInt(1, 120), posing_hold_s: optInt(5, 120) })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Check the numbers: up to 14 sessions, 120 minutes and 120 second holds." };
  const { client_id, ...rest } = p.data;
  const { error } = await supabase.from("client_settings").upsert({ client_id, ...rest, posing_hold_s: rest.posing_hold_s ?? 20 }, { onConflict: "client_id" });
  if (error) return { error: "Couldn't save. Has SQL 0032 been run?" };
  refreshClient(client_id);
  return { ok: "Saved" };
}

const feedbackInput = z.object({
  id: uuid,
  feedback: z.record(z.string().max(80), z.enum(["good", "work"])),
  coach_note: z.string().trim().max(4000),
  reply_video_path: z.string().max(300).nullable(),
});

export async function replyPosingRound(input: z.input<typeof feedbackInput>): Promise<Result> {
  const { supabase } = await requireCoach();
  const p = feedbackInput.safeParse(input);
  if (!p.success) return { error: "Couldn't save that feedback." };
  const { data: round } = await supabase.from("posing_rounds").select("client_id").eq("id", p.data.id).maybeSingle();
  if (!round) return { error: "That posing round no longer exists." };
  if (p.data.reply_video_path && !inFolder(p.data.reply_video_path, round.client_id)) return { error: "That video is in the wrong place." };
  if (!p.data.coach_note && !p.data.reply_video_path && !Object.keys(p.data.feedback).length) return { error: "Mark a pose, write a note or add a video first." };
  const { error } = await supabase
    .from("posing_rounds")
    .update({ feedback: p.data.feedback, coach_note: p.data.coach_note || null, reply_video_path: p.data.reply_video_path, replied_at: new Date().toISOString() })
    .eq("id", p.data.id);
  if (error) return { error: "Couldn't send. Please try again." };
  refreshClient(round.client_id);
  revalidatePath("/coach/checkins");
  return { ok: "Sent" };
}

/* ================= show date and roadmap ================= */

export async function saveShowDate(_prev: Result | null, form: FormData): Promise<Result> {
  const { supabase } = await requireCoach();
  const clientId = uuid.safeParse(form.get("client_id"));
  const show = String(form.get("show_date") ?? "");
  if (!clientId.success || (show && !isDate(show))) return { error: "Pick a date." };
  const { error } = await supabase.from("client_settings").upsert({ client_id: clientId.data, show_date: show || null }, { onConflict: "client_id" });
  if (error) return { error: "Couldn't save. Has SQL 0032 been run?" };
  // Federation and class drive their stage poses. Only saved when the form sends them.
  if (form.has("federation")) {
    const federation = String(form.get("federation") ?? "");
    const division = String(form.get("division") ?? "");
    if ((federation && !(FEDERATIONS as readonly string[]).includes(federation)) || (division && !(DIVISIONS as readonly string[]).includes(division))) return { error: "Pick a federation and class from the list." };
    const phase = String(form.get("comp_phase") ?? "");
    if (phase && !["prep", "offseason"].includes(phase)) return { error: "Pick a phase from the list." };
    const patch = { federation: federation || null, division: division || null, ...(division ? { competes: true } : {}) };
    let { data, error: e2 } = await supabase.from("client_intake").update({ ...patch, comp_phase: phase || null }).eq("client_id", clientId.data).select("client_id");
    // Before 0042 there's no phase column: save the rest.
    if (e2?.code === "42703" || e2?.code === "PGRST204") ({ data, error: e2 } = await supabase.from("client_intake").update(patch).eq("client_id", clientId.data).select("client_id"));
    if (e2) return { error: "Couldn't save the federation and class." };
    if (!data?.length) return { error: "Show date saved. Federation and class need their sign-up details first." };
  }
  refreshClient(clientId.data);
  return { ok: "Saved" };
}

export async function loadStarterTasks(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.safeParse(form.get("client_id"));
  if (!clientId.success) return;
  const { data: intake } = await supabase.from("client_intake").select("division, sex").eq("client_id", clientId.data).maybeSingle();
  await seedPrepTasks(supabase, clientId.data, intake?.division ?? null, intake?.sex ?? null);
  refreshClient(clientId.data);
}

export async function togglePrepTask(id: string, done: boolean): Promise<Result> {
  const { supabase } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Couldn't find that item." };
  const { data, error } = await supabase.from("prep_tasks").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id).select("client_id").maybeSingle();
  if (error || !data) return { error: "Couldn't save that. Please try again." };
  refreshClient(data.client_id);
  return {};
}

const taskInput = z.object({ client_id: uuid, title: z.string().trim().min(1).max(120), detail: z.string().trim().max(300), weeks_out: optInt(0, 52) });

/** Add an item. Clients add their own (always deletable by them); Adam's items are fixed for the client. */
export async function addPrepTask(input: { client_id: string; title: string; detail?: string; weeks_out?: number | string | null }): Promise<Result> {
  const { supabase, user, profile } = await requireProfile();
  const p = taskInput.safeParse({ ...input, detail: input.detail ?? "" });
  if (!p.success) return { error: "Give it a name (up to 120 characters)." };
  const coach = profile.role === "coach" && p.data.client_id !== user.id;
  if (!coach && p.data.client_id !== user.id) return { error: "Couldn't add that." };
  const { error } = await supabase
    .from("prep_tasks")
    .insert({ client_id: p.data.client_id, title: p.data.title, detail: p.data.detail || null, weeks_out: p.data.weeks_out, position: 999, source: coach ? "coach" : "client" });
  if (error) return { error: "Couldn't add that. Please try again." };
  refreshClient(p.data.client_id);
  return { ok: "Added" };
}

export async function deletePrepTask(id: string): Promise<Result> {
  const { supabase } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Couldn't find that item." };
  const { data } = await supabase.from("prep_tasks").delete().eq("id", id).select("client_id").maybeSingle();
  if (data) refreshClient((data as Pick<PrepTask, "client_id">).client_id);
  return {};
}

/* ================= recovery ================= */

const recoveryInput = z.object({
  client_id: uuid,
  start_date: date,
  steps: z.array(z.object({ kcal: z.number().int().min(800).max(6000).nullable(), note: z.string().trim().max(200).nullable() })).min(1).max(20),
  expected_low: z.number().min(25).max(350).nullable(),
  expected_high: z.number().min(25).max(350).nullable(),
  is_live: z.boolean(),
});

export async function saveRecovery(input: z.input<typeof recoveryInput>): Promise<Result> {
  const { supabase } = await requireCoach();
  const p = recoveryInput.safeParse(input);
  if (!p.success) return { error: "Check the numbers: calories between 800 and 6,000, weights in kg." };
  const d = p.data;
  if (d.expected_low != null && d.expected_high != null && d.expected_low > d.expected_high) return { error: "The low end of the range should be below the high end." };
  const { error } = await supabase.from("recovery_plans").upsert(
    {
      client_id: d.client_id,
      start_date: d.start_date,
      weeks: d.steps.length,
      steps: d.steps.map((s) => ({ kcal: s.kcal, note: s.note || null })),
      expected_low: d.expected_low,
      expected_high: d.expected_high,
      is_live: d.is_live,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "client_id" },
  );
  if (error) return { error: "Couldn't save. Has SQL 0032 been run?" };
  refreshClient(d.client_id);
  return { ok: d.is_live ? "Saved. They can see it." : "Saved. Hidden until you turn it on." };
}

export async function deleteRecovery(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.safeParse(form.get("client_id"));
  if (!clientId.success) return;
  await supabase.from("recovery_plans").delete().eq("client_id", clientId.data);
  refreshClient(clientId.data);
}

const checkInput = z.object({
  week_start: date,
  hunger: z.number().int().min(1).max(10),
  energy: z.number().int().min(1).max(10),
  mood: z.number().int().min(1).max(10),
  sleep: z.number().int().min(1).max(10),
  period: z.enum(["yes", "not_yet", "not_tracking"]).nullable(),
});

export async function saveRecoveryCheck(input: z.input<typeof checkInput>): Promise<Result> {
  const { supabase, user } = await requireProfile();
  const p = checkInput.safeParse(input);
  if (!p.success) return { error: "Couldn't save that." };
  const { error } = await supabase.from("recovery_checks").upsert({ client_id: user.id, ...p.data, updated_at: new Date().toISOString() }, { onConflict: "client_id,week_start" });
  if (error) return { error: "Couldn't save. Please try again." };
  refreshClient(user.id);
  return { ok: "Saved" };
}

/* ================= holiday ================= */

const holidayInput = z.object({
  id: uuid.nullable(),
  starts_on: date,
  ends_on: date,
  train: z.enum(["hotel", "none", "full", "rest"]),
  food: z.enum(["track", "simple", "off"]),
});

export async function saveHoliday(input: z.input<typeof holidayInput>): Promise<Result> {
  const { supabase, user, profile } = await requireProfile();
  const p = holidayInput.safeParse(input);
  if (!p.success) return { error: "Pick your dates and options." };
  const d = p.data;
  const today = todayIn(profile.time_zone);
  if (d.ends_on < d.starts_on) return { error: "Your back date is before you go." };
  if (d.ends_on < today) return { error: "Those dates have already passed." };
  if (Date.parse(d.ends_on) - Date.parse(d.starts_on) > 60 * 86_400_000) return { error: "Holiday mode covers up to 60 days." };
  const row = { client_id: user.id, starts_on: d.starts_on, ends_on: d.ends_on, train: d.train, food: d.food };
  const { error } = d.id ? await supabase.from("holidays").update(row).eq("id", d.id).eq("client_id", user.id) : await supabase.from("holidays").insert(row);
  if (error) return { error: "Couldn't save. Please try again." };
  refreshClient(user.id);
  revalidatePath("/coach/clients");
  return { ok: "Holiday mode saved" };
}

/** End a holiday early (or cancel one that hasn't started). */
export async function endHoliday(id: string): Promise<Result> {
  const { supabase, user, profile } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Couldn't find that." };
  const today = todayIn(profile.time_zone);
  const { data: h } = await supabase.from("holidays").select("starts_on").eq("id", id).eq("client_id", user.id).maybeSingle();
  if (!h) return { error: "Couldn't find that." };
  const { error } =
    h.starts_on >= today ? await supabase.from("holidays").delete().eq("id", id) : await supabase.from("holidays").update({ ends_on: addDays(today, -1) }).eq("id", id);
  if (error) return { error: "Couldn't change that. Please try again." };
  refreshClient(user.id);
  revalidatePath("/coach/clients");
  return { ok: "Welcome back" };
}
