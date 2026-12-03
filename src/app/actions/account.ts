"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireClientView } from "@/lib/auth";
import { emailCoachAboutRequest } from "@/lib/support-server";
import type { FormState } from "./auth";

const schema = z.object({ password: z.string().min(10, "Use at least 10 characters").max(200) });

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "That didn't work. The link may have expired, so ask for a new one." };
  redirect("/");
}

/**
 * "Delete my account" (Google Play requires a way to ask from inside the app). It sends Adam a support request
 * rather than deleting straight away: he checks nothing is owed or running (for example a self-guided Stripe
 * subscription, which must be cancelled first), then uses the existing Delete button on the client. Within 30 days.
 */
export async function requestAccountDeletion(form: FormData) {
  const { supabase, user, profile, mode } = await requireClientView();
  if (mode !== "client") redirect("/app/delete-account");
  if (form.get("confirm") !== "on") redirect("/app/delete-account?error=confirm");
  const why = String(form.get("why") ?? "").trim().slice(0, 1000);
  const subject = "Please delete my account";
  const body = `Please delete my Impact Coaching account and everything in it.${why ? `\n\nAnything else: ${why}` : ""}`;
  const { data: req, error } = await supabase.from("support_requests").insert({ client_id: user.id, topic: "other", subject }).select("id").single();
  if (error || !req) redirect("/app/delete-account?error=save");
  const { error: mErr } = await supabase.from("support_messages").insert({ request_id: req.id, sender_id: user.id, body });
  if (mErr) {
    await supabase.from("support_requests").delete().eq("id", req.id);
    redirect("/app/delete-account?error=save");
  }
  await emailCoachAboutRequest(req.id as string, profile.full_name || "A client", subject, body);
  redirect("/app/delete-account?sent=1");
}
