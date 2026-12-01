"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { isDate } from "@/lib/nutrition";
import { isClassType } from "@/lib/classes";

export type ClassResult = { error?: string; ok?: string } | null;

const uuid = z.string().uuid();
const input = z.object({
  log_date: z.string().refine((s) => isDate(s)),
  name: z.string().trim().min(1).max(60),
  class_type: z.string().refine(isClassType),
  minutes: z.preprocess((v) => Number(v), z.number().int().min(1).max(600)),
  effort: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(10).nullable()),
});
const read = (form: FormData) => Object.fromEntries(["log_date", "name", "class_type", "minutes", "effort"].map((k) => [k, form.get(k)]));
const blocked = (msg: string) => (msg.includes("row-level security") ? "Your free trial has finished, so you can't add new classes." : "Couldn't save that. Please try again.");

/** Log a class. A new class of their own is saved to Your classes first. */
export async function logClass(_prev: ClassResult, form: FormData): Promise<ClassResult> {
  const { supabase, user } = await requireProfile();
  const p = input.safeParse(read(form));
  if (!p.success) return { error: "Pick a class, its type and your minutes (1 to 600)." };
  const { name, class_type, minutes, effort, log_date } = p.data;
  if (form.get("save_own") === "1") {
    const { error } = await supabase.from("client_classes").insert({ client_id: user.id, name, class_type });
    // 23505: they already have a class with this name, which is fine.
    if (error && error.code !== "23505") return { error: blocked(error.message) };
  }
  const { error } = await supabase.from("cardio_logs").insert({ client_id: user.id, log_date, kind: name, class_type, minutes, effort });
  if (error) return { error: blocked(error.message) };
  revalidatePath("/app/train");
  return { ok: `${name} logged. Nice one.` };
}

/** Fix a class they logged wrong. */
export async function updateClass(_prev: ClassResult, form: FormData): Promise<ClassResult> {
  const { supabase, user } = await requireProfile();
  const id = uuid.safeParse(form.get("id"));
  const p = input.safeParse(read(form));
  if (!id.success || !p.success) return { error: "Minutes should be 1 to 600." };
  const { name, ...fields } = p.data;
  const { data, error } = await supabase
    .from("cardio_logs")
    .update({ ...fields, kind: name })
    .eq("id", id.data)
    .eq("client_id", user.id)
    .not("class_type", "is", null)
    .select("id");
  if (error || !data?.length) return { error: "Couldn't save that change. Please try again." };
  revalidatePath("/app/train");
  return { ok: "Updated." };
}

/** Take a class off Your classes. Classes already logged stay. */
export async function deleteOwnClass(form: FormData) {
  const { supabase, user } = await requireProfile();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  await supabase.from("client_classes").delete().eq("id", id.data).eq("client_id", user.id);
  revalidatePath("/app/train");
}
