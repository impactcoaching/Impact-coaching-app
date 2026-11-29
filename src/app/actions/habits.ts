"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";

const MAX_HABITS = 12;

/** Save a client's habits: one per line on the form, blank lines ignored. */
export async function saveHabits(form: FormData) {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("client_id"));
  if (!id.success) redirect("/coach/clients");
  const habits = String(form.get("habits") ?? "")
    .split(/\r?\n/)
    .map((h) => h.replace(/^[-•*\s]+/, "").trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, MAX_HABITS);
  const { error } = await supabase.from("client_settings").upsert({ client_id: id.data, habits }, { onConflict: "client_id" });
  revalidatePath("/app");
  redirect(`/coach/clients/${id.data}/habits?${error ? "error=1" : "saved=1"}`);
}
