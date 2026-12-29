"use server";

import { inFolder } from "@/lib/paths";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { CYCLE_PHASES, GENERAL, MODULES, PERIOD_CHANGES, templatePoses, type ModuleKey } from "@/lib/checkins";
import { hasConsent, moduleFor } from "@/lib/checkins-server";
import { addDays, todayIn } from "@/lib/nutrition";
import { POLICY_VERSION } from "@/lib/options";
import { runSelfGuidedReview, type SgReview } from "@/lib/self-guided-server";
import { checkinFormsFor } from "@/lib/forms-server";
import { cleanAnswers, type Answers } from "@/lib/forms";
import { buildWeekSummary, type WeekSummary } from "@/lib/checkin-summary";
import type { WeightUnit } from "@/lib/home";
import type { createClient } from "@/lib/supabase/server";
import { loadDailyWeek } from "@/lib/daily-checkin-server";

const uuid = z.string().uuid();
// ---------- client ----------

const answerValue = z.union([z.number().min(0).max(1_000_000), z.string().max(2000)]);
const photo = z.object({ pose: z.string().trim().min(1).max(60), path: z.string().max(300) });

const checkinInput = z.object({
  weight_kg: z.number().min(25).max(400).nullable(),
  answers: z.record(z.string().max(40), answerValue),
  module_answers: z.record(z.string().max(40), answerValue),
  measurements: z.record(z.string().max(20), z.number().min(10).max(300)).nullable(),
  cycle: z.object({ phase: z.enum(CYCLE_PHASES), period: z.enum(PERIOD_CHANGES).nullable().optional(), day: z.number().int().min(1).max(60).nullable(), note: z.string().max(500).nullable() }).nullable(),
  photos: z.array(photo).max(20),
  custom_answers: z.array(z.object({ q: z.string().max(300), a: z.string().max(2000) })).max(20).optional(),
  /** Self-guided only: "I've been ill or injured this fortnight", which holds their targets. */
  unwell: z.boolean().optional(),
  /** Answers to the coach's forms that are part of this client's check-in (0088). */
  forms: z.array(z.object({ form_id: uuid, answers: z.record(z.string().max(20), z.unknown()) })).max(10).optional(),
});

export type CheckinResult = { error?: string; ok?: boolean; review?: SgReview; nextOn?: string; note?: string; summary?: WeekSummary };

/** Their week at a glance from their own logs, for the screen straight after sending. Rules only, no AI. */
async function weekSummary(
  supabase: Awaited<ReturnType<typeof createClient>>,
  clientId: string,
  checkinId: string,
  tz: string | null,
  now: { weight_kg: number | null; answers: Record<string, unknown> },
): Promise<WeekSummary> {
  const today = todayIn(tz);
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ data: prev }, { data: logs }, { data: prog }, { data: steps }, { data: plan }, { data: prefs }] = await Promise.all([
    supabase.from("checkins").select("weight_kg, answers, created_at").eq("client_id", clientId).neq("id", checkinId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("workout_logs").select("id").eq("client_id", clientId).not("finished_at", "is", null).gte("started_at", since),
    supabase.from("programmes").select("workouts(weekdays)").eq("client_id", clientId).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("step_logs").select("steps").eq("client_id", clientId).gte("log_date", addDays(today, -6)).lte("log_date", today),
    supabase.from("cardio_plans").select("daily_steps").eq("client_id", clientId).maybeSingle(),
    supabase.from("home_prefs").select("weight_unit").eq("client_id", clientId).maybeSingle(),
  ]);
  // Daily mini check-ins that went into this one (0094).
  const daily = await loadDailyWeek(supabase, clientId, { after: (prev?.created_at as string | undefined) ?? null, upToDate: today });
  const workouts = ((prog as { workouts?: { weekdays: number[] | null }[] } | null)?.workouts ?? []);
  const planned = workouts.reduce((n, w) => n + (w.weekdays?.length ?? 0), 0);
  return buildWeekSummary({
    weightKg: now.weight_kg,
    answers: now.answers,
    previous: prev ? { weightKg: prev.weight_kg != null ? Number(prev.weight_kg) : null, answers: (prev.answers ?? {}) as Record<string, unknown> } : null,
    sessionsDone: logs?.length ?? 0,
    sessionsPlanned: planned || null,
    steps: (steps ?? []).map((x) => x.steps),
    stepTarget: plan?.daily_steps ?? null,
    unit: ((prefs?.weight_unit as WeightUnit | null) ?? "kg") as WeightUnit,
    dailyDays: daily.days,
  });
}

export async function submitCheckin(input: z.input<typeof checkinInput>): Promise<CheckinResult> {
  const { supabase, user, profile } = await requireProfile();
  const parsed = checkinInput.safeParse(input);
  if (!parsed.success) return { error: "Something in the check-in doesn't look right. Check the numbers and try again." };
  const d = parsed.data;

  const [module, { data: settings }, cycleOk, photosOk] = await Promise.all([
    moduleFor(supabase, user.id),
    supabase.from("client_settings").select("*").eq("client_id", user.id).maybeSingle(),
    hasConsent(supabase, user.id, "cycle_data"),
    hasConsent(supabase, user.id, "progress_photos"),
  ]);
  if (d.photos.length && !photosOk) return { error: "Turn on progress photos first, then add them." };
  if (d.photos.some((p) => !inFolder(p.path, user.id))) return { error: "A photo couldn't be attached." };

  // Keep only answers to questions that exist, so nothing unexpected is stored.
  const keep = (vals: Record<string, string | number>, keys: string[]) => Object.fromEntries(Object.entries(vals).filter(([k, v]) => keys.includes(k) && v !== ""));
  const moduleKeys = MODULES[module].questions.map((q) => q.key);
  const asked: string[] = (settings as { custom_questions?: string[] } | null)?.custom_questions ?? [];
  const custom = (d.custom_answers ?? []).filter((x) => asked.includes(x.q) && x.a.trim());
  // The coach's forms in this check-in: only ones really set for this client, answers tidied to their questions.
  const formAnswers: { form_id: string; answers: Answers }[] = [];
  if (d.forms?.length) {
    const mine = await checkinFormsFor(supabase, user.id);
    for (const f of mine) {
      const given = d.forms.find((x) => x.form_id === f.id);
      const { answers, missing } = cleanAnswers(f.questions, given?.answers ?? {}, user.id);
      if (missing) return { error: `Please answer: ${missing.label}` };
      if (Object.keys(answers).length) formAnswers.push({ form_id: f.id, answers });
    }
  }

  const { data: row, error } = await supabase
    .from("checkins")
    .insert({
      client_id: user.id,
      module,
      weight_kg: d.weight_kg,
      answers: { ...keep(d.answers, GENERAL.map((q) => q.key)), ...(profile.status === "self_guided" && d.unwell ? { unwell: 1 } : {}) },
      module_answers: keep(d.module_answers, moduleKeys),
      measurements: settings?.measurements ? d.measurements : null,
      cycle: cycleOk ? d.cycle : null,
      ...(custom.length ? { custom_answers: custom } : {}),
    })
    .select("id")
    .single();
  if (error?.message?.includes("one check-in")) return { error: "Your free trial includes one check-in, and you've already sent it. With coaching you check in every week." };
  if (error?.code === "42501")
    return { error: profile.status === "self_guided" ? "Your subscription isn't active, so new check-ins can't be added. Sort it in Account." : "Your free trial has finished, so new check-ins can't be added." };
  if (error || !row) return { error: "Couldn't send your check-in. Please try again." };

  for (const f of formAnswers) {
    const { error: fErr } = await supabase.rpc("answer_checkin_form", { p_form: f.form_id, p_checkin: row.id, p_answers: f.answers });
    if (fErr) console.error("[checkin forms]", fErr.message);
  }
  if (d.photos.length) {
    const taken_on = todayIn(profile.time_zone);
    const { error: pErr } = await supabase.from("progress_photos").insert(d.photos.map((p) => ({ ...p, client_id: user.id, checkin_id: row.id, taken_on })));
    if (pErr) return { error: "Your check-in was sent, but the photos didn't save. Add them again from Progress photos." };
  }
  revalidatePath("/app/checkin");
  if (profile.status === "self_guided") {
    // The fortnightly review: Adam's rules, applied straight away. A failure never loses the check-in.
    try {
      const r = await runSelfGuidedReview(user.id, row.id);
      revalidatePath("/app", "layout");
      return { ok: true, review: r.review, nextOn: r.nextOn, note: r.error };
    } catch (err) {
      console.error("[self-guided review]", err);
      return { ok: true, note: "Your check-in is saved. Your targets will update at your next check-in." };
    }
  }
  // Coached and trial: their week at a glance straight away. A failure just leaves it out.
  try {
    return { ok: true, summary: await weekSummary(supabase, user.id, row.id, profile.time_zone, { weight_kg: d.weight_kg, answers: d.answers }) };
  } catch (err) {
    console.error("[checkin summary]", err);
    return { ok: true };
  }
}

export async function addPhotos(input: { photos: z.input<typeof photo>[] }): Promise<{ error?: string }> {
  const { supabase, user, profile } = await requireProfile();
  const parsed = z.array(photo).min(1).max(20).safeParse(input.photos);
  if (!parsed.success) return { error: "Couldn't add those photos." };
  if (!(await hasConsent(supabase, user.id, "progress_photos"))) return { error: "Turn on progress photos first." };
  if (parsed.data.some((p) => !inFolder(p.path, user.id))) return { error: "A photo couldn't be attached." };
  const { error } = await supabase.from("progress_photos").insert(parsed.data.map((p) => ({ ...p, client_id: user.id, taken_on: todayIn(profile.time_zone) })));
  if (error) return { error: "Couldn't save the photos. Please try again." };
  revalidatePath("/app/progress");
  return {};
}

export async function deletePhoto(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireProfile();
  if (!uuid.safeParse(id).success) return { error: "Not found." };
  const { data } = await supabase.from("progress_photos").select("path").eq("id", id).maybeSingle();
  if (!data) return { error: "Not found." };
  const { error } = await supabase.from("progress_photos").delete().eq("id", id);
  if (error) return { error: "Couldn't delete that photo." };
  await supabase.storage.from("progress-photos").remove([data.path]);
  revalidatePath("/app/progress");
  return {};
}

/** The client turns progress photos on (recorded as a new consent, like at sign-up). */
export async function allowPhotos() {
  const { supabase, user } = await requireProfile();
  await supabase.from("consents").insert({ client_id: user.id, kind: "progress_photos", granted: true, policy_version: POLICY_VERSION });
  revalidatePath("/app/checkin");
  revalidatePath("/app/progress");
}

// ---------- coach ----------

const settingsInput = z.object({
  client_id: uuid,
  checkin_module: z.enum(Object.keys(MODULES) as [ModuleKey, ...ModuleKey[]]),
  measurements: z.boolean(),
  poses: z.array(z.string().trim().min(1).max(60)).max(20).nullable(),
  checkin_day: z.number().int().min(1).max(7).nullable(),
  custom_questions: z.array(z.string().trim().min(1).max(300)).max(20),
});

export async function saveClientSettings(form: FormData) {
  const { supabase } = await requireCoach();
  const poses = String(form.get("poses") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const day = Number(form.get("checkin_day"));
  const { data: intake } = await supabase.from("client_intake").select("competes, federation, division").eq("client_id", String(form.get("client_id") ?? "")).maybeSingle();
  const standard = templatePoses(!!intake?.competes, intake?.division ?? null, intake?.federation ?? null);
  const sameAsStandard = poses.length === standard.length && poses.every((p, i) => p === standard[i]);
  const parsed = settingsInput.safeParse({
    client_id: form.get("client_id"),
    checkin_module: form.get("checkin_module"),
    measurements: form.get("measurements") === "on",
    poses: form.get("use_template") === "on" || sameAsStandard ? null : poses.length ? poses : null,
    checkin_day: day >= 1 && day <= 7 ? day : null,
    custom_questions: String(form.get("custom_questions") ?? "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
  });
  if (!parsed.success) return;
  // Only sent by the form once 0087 is run (the column exists), so older databases still save.
  const nudge = form.get("has_nudge") === "1" ? { checkin_nudge: form.get("checkin_nudge") === "on" } : {};
  await supabase.from("client_settings").upsert({ ...parsed.data, ...nudge }, { onConflict: "client_id" });
  revalidatePath(`/coach/clients/${parsed.data.client_id}/checkins`);
}

const replyInput = z.object({
  id: uuid,
  reply: z.string().trim().max(4000).nullable(),
  video_path: z.string().max(300).nullable(),
  /** Form videos the coach has drawn on (0097). */
  clips: z.array(z.object({ path: z.string().max(300), title: z.string().trim().max(200) })).max(6).optional(),
});

export async function replyCheckin(input: z.input<typeof replyInput>): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const parsed = replyInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't send that reply." };
  const { id, reply, video_path, clips = [] } = parsed.data;
  if (!reply && !video_path && !clips.length) return { error: "Write a reply or add a video first." };
  const { data: c } = await supabase.from("checkins").select("client_id").eq("id", id).single();
  if (!c) return { error: "That check-in no longer exists." };
  if (video_path && !inFolder(video_path, c.client_id)) return { error: "That video is in the wrong place." };
  if (clips.some((x) => !inFolder(x.path, c.client_id))) return { error: "A drawn-on video is in the wrong place." };
  const { data, error } = await supabase
    .from("checkins")
    .update({ coach_reply: reply, reply_video_path: video_path, ...(clips.length ? { reply_clips: clips } : {}), replied_at: new Date().toISOString(), coach_seen_at: new Date().toISOString() })
    .eq("id", id)
    .select("client_id")
    .single();
  if (error || !data) return { error: "Couldn't send that reply. Please try again." };
  revalidatePath(`/coach/clients/${data.client_id}/checkins`);
  revalidatePath("/coach/checkins");
  return {};
}

export async function markCheckinSeen(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("id"));
  const { data } = await supabase.from("checkins").update({ coach_seen_at: new Date().toISOString() }).eq("id", id).select("client_id").single();
  if (data) {
    revalidatePath(`/coach/clients/${data.client_id}/checkins`);
    revalidatePath("/coach/checkins");
  }
}

// ---------- messages (both sides) ----------

const messageInput = z.object({
  clientId: uuid,
  body: z.string().trim().max(4000).nullable(),
  attachment_path: z.string().max(300).nullable(),
  attachment_type: z.enum(["image", "video"]).nullable(),
});

export async function sendMessage(input: z.input<typeof messageInput>): Promise<{ error?: string }> {
  const { supabase, user, profile } = await requireProfile();
  const parsed = messageInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't send that message." };
  const { clientId, body, attachment_path, attachment_type } = parsed.data;
  if (profile.role !== "coach" && clientId !== user.id) return { error: "Couldn't send that message." };
  if (!body && !attachment_path) return { error: "Write a message first." };
  if (attachment_path && (!inFolder(attachment_path, clientId) || !attachment_type)) return { error: "That file couldn't be attached." };
  const { error } = await supabase.from("messages").insert({ client_id: clientId, sender_id: user.id, body: body || null, attachment_path, attachment_type });
  if (error) return { error: "Couldn't send that message. Please try again." };
  revalidatePath(profile.role === "coach" ? `/coach/messages/${clientId}` : "/app/messages");
  return {};
}

/** Mark the other side's messages in this conversation as read. */
export async function markRead(clientId: string) {
  const { supabase, user, profile } = await requireProfile();
  if (!uuid.safeParse(clientId).success) return;
  await supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("client_id", clientId).neq("sender_id", user.id).is("read_at", null);
  // Refresh the counts so the dashboard and Messages list drop the "unread" straight away.
  if (profile.role === "coach") {
    revalidatePath("/coach");
    revalidatePath("/coach/messages");
  } else revalidatePath("/app", "layout");
}
