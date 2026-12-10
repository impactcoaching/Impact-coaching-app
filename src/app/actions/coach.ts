"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { ALLERGIES } from "@/lib/options";

const schema = z.object({
  id: z.string().uuid(),
  status: z.enum(["active", "paused", "ended", "pending"]),
});

export type StatusResult = { error?: string };

export async function setClientStatus(_prev: StatusResult, form: FormData): Promise<StatusResult> {
  const { supabase } = await requireCoach();
  const parsed = schema.safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return { error: "Something went wrong. Please refresh and try again." };
  const { data, error } = await supabase
    .from("profiles")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id)
    .eq("role", "client")
    .select("id");
  if (error) {
    console.error("setClientStatus", error);
    return { error: `Couldn't save: ${error.message}` };
  }
  if (!data?.length) return { error: "Couldn't save that change. Please refresh and try again." };
  revalidatePath("/coach", "layout");
  return {};
}

const BUCKETS = ["set-videos", "menu-photos", "progress-photos", "checkin-replies", "message-files", "form-photos"] as const;

export type DeleteResult = { error?: string };

/** Permanently delete a client: their files in every bucket, then their account and all linked rows. */
export async function deleteClient(_prev: DeleteResult, form: FormData): Promise<DeleteResult> {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Something went wrong. Please refresh and try again." };
  const { data: client } = await supabase.from("profiles").select("full_name, role").eq("id", id.data).single();
  if (!client || client.role !== "client") return { error: "Couldn't find that client." };
  const typed = String(form.get("confirm") ?? "").trim().toLowerCase();
  const name = (client.full_name ?? "").trim().toLowerCase();
  if (!name || typed !== name) return { error: "The name you typed doesn't match. Nothing was deleted." };

  for (const bucket of BUCKETS) {
    // Files sit directly in a folder named after the client.
    for (;;) {
      const { data: files, error } = await supabase.storage.from(bucket).list(id.data, { limit: 100 });
      if (error) return { error: `Couldn't remove their files (${bucket}). Nothing else was deleted. Please try again.` };
      if (!files?.length) break;
      const { data: gone, error: rmErr } = await supabase.storage.from(bucket).remove(files.map((f) => `${id.data}/${f.name}`));
      // An empty result means the delete was refused (usually the 0010 SQL hasn't been run yet).
      if (rmErr || !gone?.length) return { error: `Couldn't remove their files (${bucket}). Has the 0010 SQL been run? Nothing else was deleted.` };
    }
  }

  const { error } = await supabase.rpc("delete_client", { target: id.data });
  if (error) {
    console.error("deleteClient", error);
    return { error: `Their files are gone, but the account couldn't be deleted: ${error.message}` };
  }
  revalidatePath("/coach", "layout");
  redirect("/coach/clients?deleted=1");
}

export type GivePlansResult = { error?: string; done?: string };

/** Trials page: give a trial client the programme and nutrition plan they're missing (0026_trial_assign_reasons.sql). */
export async function givePlansNow(_prev: GivePlansResult, form: FormData): Promise<GivePlansResult> {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Something went wrong. Please refresh and try again." };
  const { data, error } = await supabase.rpc("coach_assign_trial", { client: id.data });
  // Adam: no more than 15 working sets a workout, even after the extra sets for chosen body areas (0043).
  await supabase.rpc("coach_trim_programme", { client: id.data });
  // On the days they usually train, if they've said (0056; harmless before it).
  await supabase.rpc("coach_fit_week", { client: id.data });
  if (error) {
    console.error("givePlansNow", error);
    if (error.code === "PGRST202" || error.code === "42883") return { error: "This needs a quick database update first: run 0026_trial_assign_reasons.sql in Supabase." };
    return { error: "Couldn't give their plans. Please try again." };
  }
  revalidatePath("/coach", "layout");
  const r = (data ?? {}) as { training?: string | null; nutrition?: string | null; nutrition_why?: string | null };
  const given = [r.training, r.nutrition].filter(Boolean).join(" and ");
  if (!given) return { error: r.nutrition_why === "no_stats" ? "No nutrition plan: they left their height or weight blank. Add it on their profile, then try again." : "Nothing new to give: they already have what's available." };
  return { done: `Given: ${given}.` };
}

const dietSchema = z.object({
  id: z.string().uuid(),
  eats: z.enum(["everything", "pescatarian", "vegetarian", "vegan"]),
  dietary_needs: z.string().trim().max(2000),
});

/** Adam sets or corrects a client's dietary requirements (how they eat, allergies, anything else). */
export async function saveDietaryRequirements(_prev: StatusResult, form: FormData): Promise<StatusResult> {
  const { supabase } = await requireCoach();
  const parsed = dietSchema.safeParse({ id: form.get("id"), eats: form.get("eats"), dietary_needs: form.get("dietary_needs") ?? "" });
  if (!parsed.success) return { error: "Something went wrong. Please refresh and try again." };
  const keys = ALLERGIES.map((a) => a.value as string);
  const allergies = [...new Set(form.getAll("allergies").map(String))].filter((k) => keys.includes(k));
  const { id, eats, dietary_needs } = parsed.data;
  const { data, error } = await supabase
    .from("client_intake")
    .update({ eats, allergies, dietary_needs: dietary_needs || null })
    .eq("client_id", id)
    .select("client_id");
  if (error) return { error: error.code === "42703" || error.code === "PGRST204" ? "Run SQL 0030 first, then try again." : `Couldn't save: ${error.message}` };
  if (!data?.length) return { error: "This client hasn't finished signing up yet." };
  revalidatePath(`/coach/clients/${id}`, "layout");
  return {};
}

/**
 * Self-guided page: a sign-up with a serious health answer (or plans that couldn't be given automatically) waits for
 * Adam's OK (0044). Approving starts self-guided with Adam's templates and tells them in Messages; they then add their card.
 */
export async function approveSelfGuided(form: FormData) {
  const { supabase, user } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) redirect("/coach/self-guided?hold=error");
  const { data, error } = await supabase.rpc("coach_start_self_guided", { client: id.data });
  if (error) {
    console.error("approveSelfGuided", error);
    redirect(error.code === "PGRST202" || error.code === "42883" ? "/coach/self-guided?hold=sql" : "/coach/self-guided?hold=error");
  }
  if (data !== "started") redirect("/coach/self-guided?hold=needs_adam");
  // Injury swaps and the 15-set cap.
  await supabase.rpc("coach_trim_programme", { client: id.data });
  await supabase.from("messages").insert({
    client_id: id.data,
    sender_id: user.id,
    body: "Good news, I've checked your answers and you're all set for self-guided. Your plan is ready: head to Home and add your card to start your free days.",
  });
  revalidatePath("/coach", "layout");
  redirect("/coach/self-guided?hold=approved");
}

/** Self-guided isn't right for them: the hold goes, and they stay a coaching application (or a trial) for Adam to follow up. */
export async function offerCoachingInstead(form: FormData) {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) redirect("/coach/self-guided?hold=error");
  const { error } = await supabase.from("sg_holds").delete().eq("client_id", id.data);
  if (error) console.error("offerCoachingInstead", error);
  revalidatePath("/coach", "layout");
  redirect(error ? "/coach/self-guided?hold=error" : "/coach/self-guided?hold=coaching");
}
