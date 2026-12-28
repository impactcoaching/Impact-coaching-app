"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { cleanContact, DEFAULT_REMIND, isOpen, LEAD_SOURCES, LEAD_STAGES, REMIND_IN, remindOn, type LeadSource, type LeadStage } from "@/lib/leads";

// Saving a new lead, Done and Delete go back to the list. The form does that itself once the save is back
// (components/leads/LeadButtons.tsx), and these don't revalidate: refreshing a page and leaving it at the same time
// sometimes saved but left the old page on screen. The list and Dashboard load fresh on every visit anyway.
export type LeadFormState = { error: string } | { ok: true } | null;
export type LeadResult = { error: string } | { ok: true };

const Id = z.string().uuid();
const Details = z.object({
  name: z.string().trim().min(1).max(80),
  source: z.enum(LEAD_SOURCES.map((s) => s.value) as [LeadSource, ...LeadSource[]]),
  wants: z.string().trim().max(200).transform((v) => v || null),
});
const Stage = z.enum(LEAD_STAGES.map((s) => s.value) as [LeadStage, ...LeadStage[]]);
const Remind = z.coerce.number().refine((n) => REMIND_IN.some((r) => r.days === n)).catch(DEFAULT_REMIND);

const SAVE_ERROR = "That didn't save. Please try again.";
const page = (id: string) => `/coach/leads/${id}`;

/**
 * Saved, and staying on the lead's page. No redirect to that same page: it sometimes left the old version on screen,
 * so the tap looked like it hadn't worked. The exception is clearing an earlier "didn't save" message.
 */
async function stay(id: string) {
  revalidatePath("/coach/leads", "layout");
  if ((await headers()).get("referer")?.includes("error=save")) redirect(page(id));
}

/** Add a lead, or change one's details (when the form carries an id). */
export async function saveLead(_prev: LeadFormState, form: FormData): Promise<LeadFormState> {
  const { supabase, profile } = await requireCoach();
  const d = Details.safeParse({ name: form.get("name") ?? "", source: form.get("source") ?? "", wants: form.get("wants") ?? "" });
  if (!d.success) {
    const field = d.error.issues[0]?.path[0];
    return { error: field === "name" ? "Add their name." : field === "source" ? "Pick where they found you." : "Keep what they want to a line or two." };
  }
  const contact = cleanContact(String(form.get("contact") ?? ""));
  if (contact === null) return { error: "Use their Instagram handle or an email address." };
  const row = { ...d.data, contact: contact || null };

  const id = Id.safeParse(form.get("id"));
  if (id.success) {
    const { data, error } = await supabase.from("leads").update(row).eq("id", id.data).select("id");
    if (error || !data?.length) return { error: SAVE_ERROR };
    await stay(id.data);
    return { ok: true };
  }
  const today = await coachToday(profile.time_zone);
  const { error } = await supabase.from("leads").insert({ ...row, stage_on: today, next_on: remindOn(today, Remind.parse(form.get("days"))) });
  if (error) return { error: SAVE_ERROR };
  return { ok: true };
}

/** Followed them up: note the day and set the next reminder. */
export async function followedUp(form: FormData): Promise<LeadResult> {
  const { supabase, profile } = await requireCoach();
  const id = Id.safeParse(form.get("id"));
  if (!id.success) return { error: SAVE_ERROR };
  const today = await coachToday(profile.time_zone);
  const { data, error } = await supabase
    .from("leads")
    .update({ last_on: today, next_on: remindOn(today, Remind.parse(form.get("days"))) })
    .eq("id", id.data)
    .in("stage", LEAD_STAGES.map((s) => s.value).filter(isOpen))
    .select("id");
  if (error || !data?.length) return { error: SAVE_ERROR };
  return { ok: true };
}

/** Move a lead along. Won and lost stop the reminders; moving back starts them again. */
export async function setLeadStage(form: FormData) {
  const { supabase, profile } = await requireCoach();
  const id = Id.safeParse(form.get("id"));
  const stage = Stage.safeParse(form.get("stage"));
  if (!id.success || !stage.success) redirect("/coach/leads");
  const today = await coachToday(profile.time_zone);
  const { data: lead } = await supabase.from("leads").select("stage, next_on").eq("id", id.data).maybeSingle<{ stage: LeadStage; next_on: string | null }>();
  if (!lead) redirect("/coach/leads");
  if (lead.stage !== stage.data) {
    const next_on = isOpen(stage.data) ? (lead.next_on ?? remindOn(today, DEFAULT_REMIND)) : null;
    const { error } = await supabase.from("leads").update({ stage: stage.data, stage_on: today, next_on }).eq("id", id.data);
    if (error) redirect(`${page(id.data)}?error=save`);
  }
  await stay(id.data);
}

export async function addLeadNote(form: FormData) {
  const { supabase, profile } = await requireCoach();
  const id = Id.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/leads");
  const body = z.string().trim().min(1).max(1000).safeParse(form.get("body"));
  if (!body.success) redirect(page(id.data));
  const { error } = await supabase.from("lead_notes").insert({ lead_id: id.data, body: body.data, noted_on: await coachToday(profile.time_zone) });
  if (error) redirect(`${page(id.data)}?error=save`);
  await stay(id.data);
}

export async function deleteLeadNote(form: FormData) {
  const { supabase } = await requireCoach();
  const id = Id.safeParse(form.get("id"));
  const note = Id.safeParse(form.get("note"));
  if (!id.success || !note.success) redirect("/coach/leads");
  const { error } = await supabase.from("lead_notes").delete().eq("id", note.data).eq("lead_id", id.data);
  if (error) redirect(`${page(id.data)}?error=save`);
  await stay(id.data);
}

/** Delete a lead and its notes for good. */
export async function deleteLead(form: FormData): Promise<LeadResult> {
  const { supabase } = await requireCoach();
  const id = Id.safeParse(form.get("id"));
  if (!id.success) return { error: SAVE_ERROR };
  const { error } = await supabase.from("leads").delete().eq("id", id.data);
  if (error) return { error: SAVE_ERROR };
  return { ok: true };
}
