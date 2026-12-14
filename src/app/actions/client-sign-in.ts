"use server";

import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { siteOrigin } from "@/lib/brand-server";

export type ClientSignInResult = { error?: string; ok?: string };

const NO_KEY = "This needs one setting in Vercel first: SUPABASE_SERVICE_ROLE_KEY. Add it, redeploy, then try again.";
const idSchema = z.string().uuid();
const pwSchema = z.string().min(10, "Use at least 10 characters").max(200);

type Admin = NonNullable<ReturnType<typeof adminClient>>;

/**
 * The client's sign-in record, only if they're a client in THIS coach's business (0078).
 * The service key skips row level security, so this check is the only thing stopping a coach
 * touching someone else's client. Keep it in front of every admin call here.
 */
async function myClient(form: FormData): Promise<{ admin: Admin; id: string; email: string } | { error: string }> {
  const { supabase } = await requireCoach();
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Something went wrong. Please refresh and try again." };
  const [{ data: mine }, { data: p }] = await Promise.all([
    supabase.rpc("is_my_client", { person: id.data }),
    supabase.from("profiles").select("role").eq("id", id.data).maybeSingle(),
  ]);
  if (mine !== true || p?.role !== "client") return { error: "You can only do this for your own clients." };
  const admin = adminClient();
  if (!admin) return { error: NO_KEY };
  const { data, error } = await admin.auth.admin.getUserById(id.data);
  if (error || !data.user?.email) return { error: "Couldn't find their sign-in. Please try again." };
  return { admin, id: id.data, email: data.user.email };
}

/** The coach sets a new password for a client who can't get in. They pass it on privately. */
export async function setClientPassword(_prev: ClientSignInResult, form: FormData): Promise<ClientSignInResult> {
  const pw = pwSchema.safeParse(String(form.get("password") ?? "").trim());
  if (!pw.success) return { error: pw.error.issues[0].message };
  const c = await myClient(form);
  if ("error" in c) return { error: c.error };
  const { error } = await c.admin.auth.admin.updateUserById(c.id, {
    password: pw.data,
    // An unconfirmed email also stops sign-in, so confirm it while we're here.
    email_confirm: true,
    app_metadata: { password_set_by_coach_at: new Date().toISOString() },
  });
  if (error) {
    console.error("setClientPassword", error);
    return { error: /weak|password/i.test(error.message) ? "Please pick a stronger password." : "Couldn't save it. Please try again." };
  }
  return { ok: `Done. They sign in with ${c.email} and the new password.` };
}

/** Emails the client a link to pick their own new password (same email as Forgot password). */
export async function sendClientReset(_prev: ClientSignInResult, form: FormData): Promise<ClientSignInResult> {
  const c = await myClient(form);
  if ("error" in c) return { error: c.error };
  // Sent with the server-only client so nothing lands in the coach's own sign-in cookies.
  const site = await siteOrigin();
  const { error } = await c.admin.auth.resetPasswordForEmail(c.email, { redirectTo: `${site}/auth/callback?next=/account/password` });
  if (error) {
    console.error("sendClientReset", error);
    return { error: /rate|seconds|many/i.test(error.message) ? "Too many emails just now. Try again in a minute." : "Couldn't send it. Please try again." };
  }
  return { ok: `Reset link sent to ${c.email}.` };
}
