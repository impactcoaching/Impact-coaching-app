"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { inviteMatches, inviteUrl, newInvite, splitToken } from "@/lib/invite";
import { getBrand, siteOrigin } from "@/lib/brand-server";

const NO_KEY = "This needs one setting in Vercel first: SUPABASE_SERVICE_ROLE_KEY. Add it, redeploy, then try again.";

export type AddClientResult = { error?: string; id?: string; name?: string; link?: string };

const addSchema = z.object({
  full_name: z.string().trim().min(2, "Enter their name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

/** Adam adds a client himself. Makes their account (no password yet) and gives him a link to send them. */
export async function addClient(_prev: AddClientResult, form: FormData): Promise<AddClientResult> {
  const { supabase, profile } = await requireCoach();
  // The client cap the platform admin set for this business (0081). Before that SQL, no cap.
  const { data: room } = await supabase.rpc("my_client_room");
  const r = Array.isArray(room) ? (room[0] as { clients: number; cap: number } | undefined) : undefined;
  if (r && r.clients >= r.cap) return { error: `You're at your limit of ${r.cap} clients. Get in touch to raise it.` };
  const parsed = addSchema.safeParse({ full_name: form.get("full_name"), email: form.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const admin = adminClient();
  if (!admin) return { error: NO_KEY };
  const { full_name, email } = parsed.data;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    // coach_id: the new client joins this coach's business, not just the app's first coach (0078).
    user_metadata: { full_name, start: "apply", ...(profile.coach_id ? { coach_id: profile.coach_id } : {}) },
    app_metadata: { added_by_coach: true },
  });
  if (error || !data.user) {
    if (error?.code === "email_exists" || /already/i.test(error?.message ?? "")) return { error: "That email already has an account. Look for them in your client list." };
    console.error("addClient", error);
    return { error: "Couldn't add them. Please try again." };
  }
  const invite = newInvite(data.user.id);
  const { error: metaErr } = await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { added_by_coach: true, ...invite.meta } });
  revalidatePath("/coach", "layout");
  if (metaErr) {
    console.error("addClient invite", metaErr);
    return { id: data.user.id, name: full_name, error: "They're added, but the link didn't save. Open their profile and tap New invite link." };
  }
  return { id: data.user.id, name: full_name, link: inviteUrl(invite.token, await siteOrigin()) };
}

export type InviteLinkResult = { error?: string; link?: string };

/** A fresh link for a client Adam added who hasn't finished signing up. Any older link stops working. */
export async function newInviteLink(_prev: InviteLinkResult, form: FormData): Promise<InviteLinkResult> {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Something went wrong. Please refresh and try again." };
  const admin = adminClient();
  if (!admin) return { error: NO_KEY };
  const { data: p } = await supabase.from("profiles").select("role, status").eq("id", id.data).maybeSingle();
  if (!p || p.role !== "client" || p.status !== "signing_up") return { error: "They've already finished signing up, so they can sign in as normal." };
  const { data, error } = await admin.auth.admin.getUserById(id.data);
  if (error || !data.user?.app_metadata?.added_by_coach) return { error: "This client signed up themselves, so they already have a password." };
  const invite = newInvite(id.data);
  const { error: upErr } = await admin.auth.admin.updateUserById(id.data, { app_metadata: { added_by_coach: true, ...invite.meta } });
  if (upErr) return { error: "Couldn't make a new link. Please try again." };
  return { link: inviteUrl(invite.token, await siteOrigin()) };
}

export type AcceptInviteResult = { error?: string };

const acceptSchema = z.object({
  token: z.string().max(200),
  password: z.string().min(10, "Use at least 10 characters for your password").max(200),
});

/** The client opens Adam's link, picks a password, and carries on to the sign-up form. */
export async function acceptInvite(_prev: AcceptInviteResult, form: FormData): Promise<AcceptInviteResult> {
  const { COACH_NAME } = await getBrand();
  const parsed = acceptSchema.safeParse({ token: form.get("token"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const parts = splitToken(parsed.data.token);
  const admin = adminClient();
  if (!parts || !admin) return { error: `This link isn't working. Please ask ${COACH_NAME} for a new one.` };
  const { data } = await admin.auth.admin.getUserById(parts.userId);
  const user = data?.user;
  if (!user?.email || !inviteMatches(parts.secret, user.app_metadata)) return { error: `This link has run out or has already been used. Please ask ${COACH_NAME} for a new one.` };

  const { error } = await admin.auth.admin.updateUserById(user.id, {
    password: parsed.data.password,
    email_confirm: true,
    app_metadata: { added_by_coach: true, invite_hash: null, invite_expires_at: null, invite_used_at: new Date().toISOString() },
  });
  if (error) {
    console.error("acceptInvite", error);
    return { error: /weak|password/i.test(error.message) ? "Please pick a stronger password." : "Something went wrong. Please try again." };
  }
  const supabase = await createClient();
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.password });
  if (signInErr) redirect("/login");
  redirect("/welcome");
}
