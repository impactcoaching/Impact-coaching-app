"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { nextDue, REPEATS, type Repeat } from "@/lib/tasks-shared";

const backOf = (form: FormData) => {
  const b = String(form.get("back") ?? "");
  return b.startsWith("/coach") && !b.startsWith("//") ? b.split("#")[0] : "/coach/tasks";
};

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const taskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  note: z.string().trim().max(2000).optional().transform((v) => v || null),
  client_id: z.union([z.string().uuid(), z.literal("")]).optional().transform((v) => v || null),
  due_on: z.union([date, z.literal("")]).optional().transform((v) => v || null),
  repeat: z.enum(REPEATS.map((r) => r.value) as [Repeat, ...Repeat[]]).default("none"),
});

function read(form: FormData) {
  return taskSchema.safeParse({
    title: form.get("title") ?? "",
    note: form.get("note") ?? "",
    client_id: form.get("client_id") ?? "",
    due_on: form.get("due_on") ?? "",
    repeat: form.get("repeat") || "none",
  });
}

function refresh(back: string) {
  revalidatePath("/coach");
  revalidatePath("/coach/tasks");
  revalidatePath(back);
}

export async function addTask(form: FormData) {
  const { supabase, user } = await requireCoach();
  const back = backOf(form);
  const d = read(form);
  if (!d.success) redirect(`${back}${back.includes("?") ? "&" : "?"}task=check`);
  // A repeat needs a date to repeat from.
  const repeat = d.data.due_on ? d.data.repeat : "none";
  const { error } = await supabase.from("coach_tasks").insert({ ...d.data, repeat, coach_id: user.id });
  refresh(back);
  if (error) redirect(`${back}${back.includes("?") ? "&" : "?"}task=error`);
  redirect(back);
}

export async function updateTask(form: FormData) {
  const { supabase } = await requireCoach();
  const back = backOf(form);
  const id = z.string().uuid().safeParse(form.get("id"));
  const d = read(form);
  if (!id.success || !d.success) redirect(`${back}${back.includes("?") ? "&" : "?"}task=check`);
  const repeat = d.data.due_on ? d.data.repeat : "none";
  await supabase.from("coach_tasks").update({ ...d.data, repeat }).eq("id", id.data);
  refresh(back);
  redirect(back);
}

/** Tick off (or untick). Ticking a repeating task adds the next one. */
export async function toggleTask(form: FormData) {
  const { supabase, user, profile } = await requireCoach();
  const back = backOf(form);
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) redirect(back);
  const { data: t } = await supabase.from("coach_tasks").select("*").eq("id", id.data).maybeSingle();
  if (t) {
    if (t.done_at) {
      await supabase.from("coach_tasks").update({ done_at: null }).eq("id", t.id);
    } else {
      await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", t.id);
      const next = t.due_on ? nextDue(t.due_on, t.repeat as Repeat, await coachToday(profile.time_zone)) : null;
      if (next) {
        await supabase.from("coach_tasks").insert({ coach_id: user.id, client_id: t.client_id, title: t.title, note: t.note, due_on: next, repeat: t.repeat });
        // Unticking later shouldn't leave two copies, so the old one stops repeating.
        await supabase.from("coach_tasks").update({ repeat: "none" }).eq("id", t.id);
      }
    }
  }
  refresh(back);
  redirect(back);
}

export async function deleteTask(form: FormData) {
  const { supabase } = await requireCoach();
  const back = backOf(form);
  const id = z.string().uuid().safeParse(form.get("id"));
  if (id.success) await supabase.from("coach_tasks").delete().eq("id", id.data);
  refresh(back);
  redirect(back);
}
