"use server";

// Admin screen actions (0081). Each checks it's the platform admin with two-step sign-in, changes the coaches row
// through the admin's own sign-in (the database checks again), and writes a line to the audit log.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, requireAdmin } from "@/lib/admin-server";
import { FEATURE_KEYS } from "@/lib/features";
import { cleanVideoUrl } from "@/lib/onboarding";
import { stripe } from "@/lib/stripe";
import { adminClient } from "@/lib/supabase/admin";

export type AdminState = { ok?: string; error?: string } | null;
const uuid = z.string().uuid();

async function admin() {
  const ctx = await requireAdmin();
  if (!ctx.twoStep) redirect("/coach/admin");
  return ctx;
}

const settingsSchema = z.object({
  coach_id: uuid,
  client_cap: z.coerce.number().int().min(0).max(1000),
  ai_enabled: z.enum(["on", "off"]),
  admin_note: z.string().trim().max(2000).optional(),
});

/** Client cap, AI, features switched off from above, and a private note. */
export async function saveCoachLimits(_: AdminState, form: FormData): Promise<AdminState> {
  const { supabase, user } = await admin();
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  // Ticked = allowed. Only the unticked ones are stored, as false.
  const off: Record<string, boolean> = {};
  for (const k of FEATURE_KEYS) if (form.get(`f_${k}`) !== "on") off[k] = false;
  const { data: before } = await supabase.from("coaches").select("client_cap, ai_enabled, admin_features").eq("id", d.coach_id).maybeSingle();
  const { error } = await supabase
    .from("coaches")
    .update({ client_cap: d.client_cap, ai_enabled: d.ai_enabled === "on", admin_features: off, admin_note: d.admin_note || null })
    .eq("id", d.coach_id);
  if (error) return { error: "Couldn't save that. Has 0081 been run?" };
  await audit(user.id, d.coach_id, "limits", { before, after: { client_cap: d.client_cap, ai_enabled: d.ai_enabled === "on", admin_features: off } });
  revalidatePath("/coach/admin", "layout");
  return { ok: "Saved." };
}

/** Pause (read only, whatever they've paid) or reactivate a business. */
export async function setCoachPaused(form: FormData) {
  const { supabase, user } = await admin();
  const id = uuid.safeParse(form.get("coach_id"));
  if (!id.success) return;
  const pause = form.get("pause") === "on";
  const { data: c } = await supabase.from("coaches").select("is_owner, billing_status").eq("id", id.data).maybeSingle();
  if (!c || c.is_owner) return;
  const status = pause ? "paused" : c.billing_status === "trialing" ? "trial" : c.billing_status === "active" ? "active" : c.billing_status === "past_due" || c.billing_status === "unpaid" ? "past_due" : "trial";
  const { error } = await supabase.from("coaches").update({ status }).eq("id", id.data);
  if (!error) await audit(user.id, id.data, pause ? "pause" : "reactivate", { status });
  revalidatePath("/coach/admin", "layout");
}

/** Push the end of a coach's free month back, in Stripe (the webhook then updates the app). */
export async function extendTrial(_: AdminState, form: FormData): Promise<AdminState> {
  const { supabase, user } = await admin();
  const id = uuid.safeParse(form.get("coach_id"));
  const days = z.coerce.number().int().min(1).max(90).safeParse(form.get("days"));
  if (!id.success || !days.success) return { error: "Pick 1 to 90 days." };
  const { data: c } = await supabase.from("coaches").select("stripe_subscription_id, billing_status, trial_ends_at").eq("id", id.data).maybeSingle();
  if (!c?.stripe_subscription_id || c.billing_status !== "trialing") return { error: "Only a coach in their free month can have it extended." };
  const from = Math.max(Date.now(), Date.parse(c.trial_ends_at ?? "") || 0);
  const trialEnd = Math.floor(from / 1000) + days.data * 86_400;
  try {
    await stripe("POST", `subscriptions/${c.stripe_subscription_id}`, { trial_end: trialEnd, proration_behavior: "none" });
  } catch (e) {
    console.error("[admin-extend]", e);
    return { error: "Stripe didn't accept that. Try again shortly." };
  }
  // Save straight away too, in case the webhook is slow.
  const db = adminClient();
  if (db) await db.from("coaches").update({ trial_ends_at: new Date(trialEnd * 1000).toISOString() }).eq("id", id.data);
  await audit(user.id, id.data, "extend_trial", { days: days.data, until: new Date(trialEnd * 1000).toISOString() });
  revalidatePath("/coach/admin", "layout");
  return { ok: `Free month extended by ${days.data} days.` };
}

const annSchema = z.object({
  body: z.string().trim().min(1, "Write the announcement").max(500),
  link: z
    .string()
    .trim()
    .refine((v) => v === "" || /^(https:\/\/|\/)/.test(v), "Links start with https:// or /")
    .optional(),
  days: z.coerce.number().int().min(1).max(60).default(14),
});

/** A short note on every coach's dashboard, for a set number of days. */
export async function postAnnouncement(_: AdminState, form: FormData): Promise<AdminState> {
  const { supabase, user } = await admin();
  const parsed = annSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const ends = new Date(Date.now() + d.days * 86_400_000).toISOString();
  const { error } = await supabase.from("announcements").insert({ body: d.body, link: d.link || null, ends_at: ends });
  if (error) return { error: "Couldn't post that. Has 0081 been run?" };
  await audit(user.id, null, "announcement", { body: d.body, days: d.days });
  revalidatePath("/coach", "layout");
  return { ok: "Posted. Every coach sees it on their dashboard." };
}

export async function endAnnouncement(form: FormData) {
  const { supabase, user } = await admin();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const { error } = await supabase.from("announcements").update({ ends_at: new Date().toISOString() }).eq("id", id.data);
  if (!error) await audit(user.id, null, "announcement_end", { id: id.data });
  revalidatePath("/coach", "layout");
}

/** The welcome video new coaches see on their set-up list (0082). Empty removes it. */
export async function saveWelcomeVideo(_: AdminState, form: FormData): Promise<AdminState> {
  const { supabase, user } = await admin();
  const raw = String(form.get("url") ?? "").trim();
  const url = raw ? cleanVideoUrl(raw) : null;
  if (raw && !url) return { error: "Paste the full link, starting https://" };
  const { error } = await supabase.from("platform_settings").upsert({ key: "welcome_video", value: url, updated_at: new Date().toISOString() });
  if (error) return { error: "Couldn't save that. Has 0082 been run?" };
  await audit(user.id, null, "welcome_video", { url });
  revalidatePath("/coach", "layout");
  return { ok: url ? "Saved. New coaches see it on their set-up list." : "Removed." };
}
