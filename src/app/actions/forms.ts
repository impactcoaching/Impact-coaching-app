"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { CATEGORIES, REPEAT_WEEKS, STARTERS, cleanAnswers, cleanQuestions, type Category, type FormQuestion } from "@/lib/forms";
import { addDays, todayIn } from "@/lib/nutrition";

const uuid = z.string().uuid();
const needsSql = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /form/.test(e.message ?? "") && /does not exist|schema cache/.test(e.message ?? ""));

function refresh(formId?: string) {
  revalidatePath("/coach/forms");
  if (formId) revalidatePath(`/coach/forms/${formId}`);
}

// ---------- coach: forms ----------

/** A new form, blank or copied from a starter. Opens the builder. */
export async function createForm(form: FormData) {
  const { supabase } = await requireCoach();
  const starter = STARTERS.find((s) => s.key === form.get("starter"));
  const { data, error } = await supabase
    .from("forms")
    .insert(starter ? { title: starter.title, intro: starter.intro, category: starter.category, questions: starter.questions() } : { title: "New form", category: "other", questions: [] })
    .select("id")
    .single();
  if (error || !data) redirect(`/coach/forms?error=${needsSql(error) ? "sql" : "save"}`);
  refresh();
  redirect(`/coach/forms/${data.id}${starter ? "" : "?new=1"}`);
}

const formInput = z.object({
  id: uuid,
  title: z.string().trim().min(1).max(80),
  intro: z
    .string()
    .trim()
    .max(600)
    .transform((s) => s || null),
  category: z.enum(CATEGORIES.map((c) => c.value) as [Category, ...Category[]]),
  questions: z.unknown(),
});

export async function saveForm(input: { id: string; title: string; intro: string; category: string; questions: FormQuestion[] }): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const parsed = formInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.some((i) => i.path[0] === "title") ? "Give the form a name." : "Something doesn't look right." };
  const qs = cleanQuestions(parsed.data.questions);
  if (!qs) return { error: "Every question needs wording, and choice questions need at least 2 options." };
  const { error } = await supabase.from("forms").update({ title: parsed.data.title, intro: parsed.data.intro, category: parsed.data.category, questions: qs }).eq("id", parsed.data.id);
  if (error) return { error: "That didn't save. Please try again." };
  refresh(parsed.data.id);
  return {};
}

/** Delete a form. Answers already given stay on clients' pages (they keep their own copy of the questions). */
export async function deleteForm(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/forms");
  // Unanswered copies go too, so clients aren't left with a form nobody will read.
  await supabase.from("form_sends").delete().eq("form_id", id.data).eq("status", "open");
  await supabase.from("forms").delete().eq("id", id.data);
  refresh();
  revalidatePath("/app", "layout");
  redirect("/coach/forms?deleted=1");
}

// ---------- coach: sending ----------

const sendInput = z.object({
  form_id: uuid,
  client_ids: z.array(uuid).min(1).max(200),
  /** send: a form to fill in now. checkin: asked at every check-in. */
  mode: z.enum(["send", "checkin"]),
  due_days: z.number().int().min(0).max(30).nullable(),
  repeat_weeks: z
    .number()
    .int()
    .refine((n) => (REPEAT_WEEKS as readonly number[]).includes(n))
    .nullable(),
  message: z
    .string()
    .trim()
    .max(500)
    .transform((s) => s || null),
});

export async function sendForm(input: z.input<typeof sendInput>): Promise<{ error?: string; count?: number }> {
  const { supabase, profile } = await requireCoach();
  const parsed = sendInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.some((i) => i.path[0] === "client_ids") ? "Pick at least one client." : "Something doesn't look right." };
  const d = parsed.data;
  const [{ data: f }, { data: people }] = await Promise.all([
    supabase.from("forms").select("id, title, intro, questions").eq("id", d.form_id).maybeSingle(),
    // Only this coach's own clients come back (row level security), so a forged id is simply dropped.
    supabase.from("profiles").select("id, time_zone, status").eq("role", "client").in("id", d.client_ids),
  ]);
  if (!f) return { error: "That form has gone. Refresh the page." };
  const qs = (f.questions ?? []) as FormQuestion[];
  if (!qs.length) return { error: "Add a question first." };
  const clients = (people ?? []).filter((p) => p.status !== "ended" && p.status !== "signing_up" && p.id !== profile.id);
  if (!clients.length) return { error: "Pick at least one client." };

  if (d.mode === "checkin") {
    const { error } = await supabase.from("form_checkin_clients").upsert(
      clients.map((c) => ({ form_id: f.id, client_id: c.id })),
      { onConflict: "form_id,client_id", ignoreDuplicates: true },
    );
    if (error) return { error: "That didn't save. Please try again." };
  } else {
    const rows = clients.map((c) => {
      const today = todayIn(c.time_zone as string | null);
      return {
        form_id: f.id,
        client_id: c.id,
        title: f.title,
        intro: f.intro,
        message: d.message,
        questions: qs,
        due_on: d.due_days != null ? addDays(today, d.due_days) : null,
      };
    });
    const { error } = await supabase.from("form_sends").insert(rows);
    if (error) return { error: "That didn't send. Please try again." };
    if (d.repeat_weeks) {
      const { error: rErr } = await supabase.from("form_repeats").upsert(
        clients.map((c) => ({
          form_id: f.id,
          client_id: c.id,
          every_weeks: d.repeat_weeks,
          due_days: d.due_days,
          message: d.message,
          next_on: addDays(todayIn(c.time_zone as string | null), d.repeat_weeks! * 7),
        })),
        { onConflict: "form_id,client_id" },
      );
      if (rErr) return { error: "Sent, but the repeat didn't save. Try setting it again.", count: clients.length };
    }
  }
  refresh(f.id);
  for (const c of clients) revalidatePath(`/coach/clients/${c.id}/forms`);
  revalidatePath("/app", "layout");
  return { count: clients.length };
}

/** Stop asking a form in someone's check-in. */
export async function removeFromCheckin(form: FormData) {
  const { supabase } = await requireCoach();
  const f = uuid.safeParse(form.get("form_id"));
  const c = uuid.safeParse(form.get("client_id"));
  if (f.success && c.success) await supabase.from("form_checkin_clients").delete().eq("form_id", f.data).eq("client_id", c.data);
  refresh(f.success ? f.data : undefined);
  if (c.success) revalidatePath(`/coach/clients/${c.data}/forms`);
}

/** Stop a repeat. */
export async function stopRepeat(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) await supabase.from("form_repeats").delete().eq("id", id.data);
  refresh(String(form.get("form_id") ?? "") || undefined);
  const c = String(form.get("client_id") ?? "");
  if (uuid.safeParse(c).success) revalidatePath(`/coach/clients/${c}/forms`);
}

/** Take back a form that hasn't been answered yet. */
export async function cancelSend(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) await supabase.from("form_sends").delete().eq("id", id.data).eq("status", "open");
  refresh(String(form.get("form_id") ?? "") || undefined);
  const c = String(form.get("client_id") ?? "");
  if (uuid.safeParse(c).success) revalidatePath(`/coach/clients/${c}/forms`);
  revalidatePath("/app", "layout");
}

/** Mark answers as read (so they drop out of "new"). */
export async function markSendSeen(id: string) {
  const { supabase } = await requireCoach();
  if (!uuid.safeParse(id).success) return;
  await supabase.from("form_sends").update({ seen_at: new Date().toISOString() }).eq("id", id).is("seen_at", null);
  revalidatePath("/coach/forms");
  revalidatePath("/coach");
}

// ---------- client ----------

/** Save answers as the client goes, or send them (submit). */
export async function saveFormAnswers(input: { id: string; answers: unknown; submit: boolean }): Promise<{ error?: string; ok?: boolean }> {
  const { supabase, user } = await requireProfile();
  if (!uuid.safeParse(input.id).success) return { error: "Not found." };
  const { data: send } = await supabase.from("form_sends").select("id, client_id, questions, status").eq("id", input.id).eq("client_id", user.id).maybeSingle();
  if (!send) return { error: "Not found." };
  if (send.status !== "open") return { error: "This form has already been sent." };
  const { answers, missing } = cleanAnswers((send.questions ?? []) as FormQuestion[], input.answers, user.id);
  if (input.submit && missing) return { error: `Please answer: ${missing.label}` };
  const { data: ok, error } = await supabase.rpc("save_form_answers", { p_send: send.id, p_answers: answers, p_submit: !!input.submit });
  if (error?.code === "42501") return { error: "Your app is read only at the moment, so this can't be sent." };
  if (error || !ok) return { error: "That didn't save. Check your signal and try again." };
  revalidatePath("/app/forms", "layout");
  if (input.submit) {
    revalidatePath("/app");
    revalidatePath("/coach/forms");
    revalidatePath(`/coach/clients/${user.id}/forms`);
  }
  return { ok: true };
}
