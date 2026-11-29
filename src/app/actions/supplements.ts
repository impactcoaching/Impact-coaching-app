"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { MAX_SUPPLEMENTS, supplementSchema } from "@/lib/supplements";

/** Save a client's supplement list (sent as JSON from the editor). An empty list hides it from the client. */
export async function saveSupplements(form: FormData) {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("client_id"));
  if (!id.success) redirect("/coach/clients");
  const back = `/coach/clients/${id.data}/supplements`;
  let raw: unknown = [];
  try {
    raw = JSON.parse(String(form.get("supplement_list") ?? "[]"));
  } catch {
    raw = [];
  }
  const parsed = z.array(supplementSchema).max(MAX_SUPPLEMENTS).safeParse(raw);
  if (!parsed.success) redirect(`${back}?error=list`);
  const { error } = await supabase
    .from("client_settings")
    .upsert({ client_id: id.data, supplements: parsed.data, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
  revalidatePath("/app");
  revalidatePath("/app/food");
  redirect(`${back}?${error ? "error=save" : "saved=1"}`);
}
