"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { coachZone } from "@/lib/tasks";
import { nowIn, STARTER_SEQUENCE } from "@/lib/scheduled";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/);
const body = z.string().trim().min(1).max(4000);
const BASE = "/coach/messages/scheduled";

function refresh(extra?: string) {
  revalidatePath(BASE);
  revalidatePath(`${BASE}/sequences`);
  revalidatePath(`${BASE}/nudge`);
  if (extra) revalidatePath(extra);
}

const ids = (form: FormData) => [...new Set(form.getAll("member").map(String).filter((v) => uuid.safeParse(v).success))];

// ---------- one-off messages ----------

const oneOff = z.object({
  body,
  send_on: date,
  send_time: time,
  email: z.boolean(),
});

/** The fields shared by new and edited messages, or an error code for the page. */
async function readOneOff(form: FormData, profileTz: string | null) {
  const to = form.get("to") === "group" ? "group" : "clients";
  const group = uuid.safeParse(form.get("group_id"));
  const clientIds = to === "clients" ? ids(form) : [];
  if (to === "clients" && !clientIds.length) return { err: "to" as const };
  if (to === "group" && !group.success) return { err: "group" as const };
  const d = oneOff.safeParse({ body: form.get("body") ?? "", send_on: form.get("send_on"), send_time: form.get("send_time"), email: form.get("email") === "on" && to === "clients" });
  if (!d.success) return { err: d.error.issues[0]?.path[0] === "body" ? ("body" as const) : ("when" as const) };
  // A group is one chat, so it goes at the coach's time. Clients default to their own time.
  const mine = to === "group" || form.get("zone") === "mine";
  return {
    row: {
      ...d.data,
      client_ids: clientIds,
      group_id: to === "group" && group.success ? group.data : null,
      zone: mine ? await coachZone(profileTz) : null,
    },
  };
}

export async function scheduleMessage(form: FormData) {
  const { supabase, profile } = await requireCoach();
  const r = await readOneOff(form, profile.time_zone);
  if ("err" in r) redirect(`${BASE}?err=${r.err}#new`);
  const { error } = await supabase.from("scheduled_messages").insert(r.row);
  if (error) {
    console.error("[scheduled] insert", error.message);
    redirect(`${BASE}?err=save#new`);
  }
  // Due already (e.g. "now" or a time that's passed)? Send it straight away rather than in 5 minutes.
  await supabase.rpc("run_scheduled_messages");
  refresh();
  redirect(`${BASE}?ok=1`);
}

export async function updateScheduled(form: FormData) {
  const { supabase, profile } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect(BASE);
  const r = await readOneOff(form, profile.time_zone);
  if ("err" in r) redirect(`${BASE}/${id.data}?err=${r.err}`);
  await supabase.from("scheduled_messages").update(r.row).eq("id", id.data).eq("status", "scheduled");
  await supabase.rpc("run_scheduled_messages");
  refresh();
  redirect(BASE);
}

export async function cancelScheduled(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  await supabase.from("scheduled_messages").update({ status: "cancelled" }).eq("id", id.data).eq("status", "scheduled");
  refresh();
}

/** Send it now to everyone still waiting for it. */
export async function sendScheduledNow(form: FormData) {
  const { supabase, profile } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const zone = await coachZone(profile.time_zone);
  const n = nowIn(zone);
  await supabase.from("scheduled_messages").update({ send_on: n.date, send_time: n.time, zone }).eq("id", id.data).eq("status", "scheduled");
  await supabase.rpc("run_scheduled_messages");
  refresh();
}

// ---------- sequences ----------

const seqForm = z.object({
  name: z.string().trim().min(1).max(60),
  starts_on: z.enum(["accept", "signup", "manual"]),
});

export async function createSequence(form: FormData) {
  const { supabase } = await requireCoach();
  const starter = form.get("starter") === "1";
  const d = starter ? { success: true as const, data: { name: STARTER_SEQUENCE.name, starts_on: "accept" as const } } : seqForm.safeParse({ name: form.get("name") ?? "", starts_on: form.get("starts_on") || "accept" });
  if (!d.success) redirect(`${BASE}/sequences?err=name`);
  const { data: q, error } = await supabase.from("message_sequences").insert({ ...d.data, active: false }).select("id, coach_id").single();
  if (error || !q) {
    console.error("[scheduled] sequence", error?.message);
    redirect(`${BASE}/sequences?err=save`);
  }
  if (starter) await supabase.from("sequence_steps").insert(STARTER_SEQUENCE.steps.map((s) => ({ ...s, sequence_id: q.id, coach_id: q.coach_id })));
  refresh();
  redirect(`${BASE}/sequences/${q.id}`);
}

export async function updateSequence(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const d = seqForm.safeParse({ name: form.get("name") ?? "", starts_on: form.get("starts_on") || "accept" });
  if (!id.success) redirect(`${BASE}/sequences`);
  if (!d.success) redirect(`${BASE}/sequences/${id.data}?err=name`);
  await supabase.from("message_sequences").update(d.data).eq("id", id.data);
  refresh(`${BASE}/sequences/${id.data}`);
}

export async function setSequenceOn(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  await supabase.from("message_sequences").update({ active: form.get("active") === "1" }).eq("id", id.data);
  await supabase.rpc("run_scheduled_messages");
  refresh(`${BASE}/sequences/${id.data}`);
}

export async function deleteSequence(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) await supabase.from("message_sequences").delete().eq("id", id.data);
  refresh();
  redirect(`${BASE}/sequences`);
}

const stepForm = z.object({
  day_offset: z.number().int().min(0).max(365),
  send_time: time,
  body,
  email: z.boolean(),
});

function readStep(form: FormData) {
  return stepForm.safeParse({
    day_offset: Number(form.get("day_offset") ?? 0),
    send_time: form.get("send_time"),
    body: form.get("body") ?? "",
    email: form.get("email") === "on",
  });
}

export async function addStep(form: FormData) {
  const { supabase } = await requireCoach();
  const seq = uuid.safeParse(form.get("sequence_id"));
  if (!seq.success) redirect(`${BASE}/sequences`);
  const d = readStep(form);
  if (!d.success) redirect(`${BASE}/sequences/${seq.data}?err=step`);
  const { data: q } = await supabase.from("message_sequences").select("coach_id").eq("id", seq.data).single();
  if (!q) redirect(`${BASE}/sequences`);
  const { error } = await supabase.from("sequence_steps").insert({ ...d.data, sequence_id: seq.data, coach_id: q.coach_id });
  if (error) redirect(`${BASE}/sequences/${seq.data}?err=save`);
  refresh(`${BASE}/sequences/${seq.data}`);
}

export async function updateStep(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const seq = uuid.safeParse(form.get("sequence_id"));
  if (!id.success || !seq.success) return;
  const d = readStep(form);
  if (!d.success) redirect(`${BASE}/sequences/${seq.data}?err=step`);
  await supabase.from("sequence_steps").update(d.data).eq("id", id.data);
  refresh(`${BASE}/sequences/${seq.data}`);
}

export async function deleteStep(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const seq = uuid.safeParse(form.get("sequence_id"));
  if (!id.success || !seq.success) return;
  await supabase.from("sequence_steps").delete().eq("id", id.data);
  refresh(`${BASE}/sequences/${seq.data}`);
}

/** Start the sequence for clients now (their Day 0 is today). */
export async function addToSequence(form: FormData) {
  const { supabase } = await requireCoach();
  const seq = uuid.safeParse(form.get("sequence_id"));
  if (!seq.success) return;
  const people = ids(form);
  const { data: q } = await supabase.from("message_sequences").select("coach_id").eq("id", seq.data).single();
  if (!q || !people.length) return;
  // Someone who was in it before starts again from Day 0.
  await supabase.from("sequence_enrolments").delete().eq("sequence_id", seq.data).in("client_id", people);
  await supabase.from("sequence_enrolments").insert(people.map((client_id) => ({ sequence_id: seq.data, coach_id: q.coach_id, client_id })));
  await supabase.rpc("run_scheduled_messages");
  refresh(`${BASE}/sequences/${seq.data}`);
}

export async function stopInSequence(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const seq = uuid.safeParse(form.get("sequence_id"));
  if (!id.success || !seq.success) return;
  await supabase.from("sequence_enrolments").update({ stopped_at: new Date().toISOString() }).eq("id", id.data);
  refresh(`${BASE}/sequences/${seq.data}`);
}

// ---------- check-in nudge ----------

const nudgeForm = z.object({
  enabled: z.boolean(),
  send_time: time,
  body,
  email: z.boolean(),
  skip_days: z.number().int().min(1).max(7),
});

export async function saveNudge(form: FormData) {
  const { supabase, profile } = await requireCoach();
  const d = nudgeForm.safeParse({
    enabled: form.get("enabled") === "on",
    send_time: form.get("send_time"),
    body: form.get("body") ?? "",
    email: form.get("email") === "on",
    skip_days: Number(form.get("skip_days") ?? 4),
  });
  if (!d.success) redirect(`${BASE}/nudge?err=1`);
  const { error } = await supabase.from("checkin_nudges").upsert({ ...d.data, coach_id: profile.coach_id, updated_at: new Date().toISOString() }, { onConflict: "coach_id" });
  if (error) {
    console.error("[scheduled] nudge", error.message);
    redirect(`${BASE}/nudge?err=save`);
  }
  refresh();
}
