"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Profile } from "@/lib/auth";
import { hasTwoStep, verifyPath } from "@/lib/mfa";
import { getBrand, siteOrigin } from "@/lib/brand-server";
import { TRIAL_OPEN } from "@/lib/trial";

export type FormState = { error?: string; ok?: string } | undefined;

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const { COACH_NAME, HE } = await getBrand();
  const parsed = signInSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: "That email and password don't match. Try again, or reset your password." };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).single<Profile>();
  if (!profile) {
    await supabase.auth.signOut();
    return { error: `You're signed in, but your account isn't fully set up yet. Please message ${COACH_NAME} so ${HE} can sort it out.` };
  }
  // Two-step sign-in: a new sign-in always needs the code from the authenticator app.
  if (hasTwoStep(data.user)) redirect(verifyPath(homeFor(profile)));
  redirect(homeFor(profile));
}

const joinSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your name").max(120),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(10, "Use at least 10 characters for your password").max(200),
  start: z.enum(["trial", "apply", "self"]).default("apply"),
  from: z.enum(["ig"]).optional(),
  // A fixed-term package's join link (0077), e.g. "shred".
  offer: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,39}$/)
    .optional(),
});

export async function join(_: FormState, form: FormData): Promise<FormState> {
  const { IS_IMPACT, COACH_ID, BRAND_NAME, ACCENT } = await getBrand();
  const parsed = joinSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const site = await siteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    // A copy of the app for another coach has no free trial or self-guided tier: everyone applies.
    // first_name, brand and accent are only for the Supabase email templates (docs/auth-emails.md).
    options: { data: { full_name: parsed.data.full_name, first_name: parsed.data.full_name.split(/\s+/)[0], brand: BRAND_NAME, accent: ACCENT, start: IS_IMPACT && (parsed.data.start !== "trial" || TRIAL_OPEN) ? parsed.data.start : "apply", ...(COACH_ID && !IS_IMPACT ? { coach_id: COACH_ID } : {}), ...(parsed.data.from === "ig" ? { source: "instagram" } : {}), ...(parsed.data.offer ? { offer: parsed.data.offer } : {}) }, emailRedirectTo: `${site}/auth/callback?next=/welcome` },
  });
  if (error) return { error: error.message };
  // If email confirmation is on, there's no session yet.
  if (!data.session) return { ok: "Check your email for a link to confirm your address, then you can carry on." };
  redirect("/welcome");
}

const resetSchema = z.object({ email: z.string().trim().email("Enter a valid email address") });

export async function sendReset(_: FormState, form: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const site = await siteOrigin();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${site}/auth/callback?next=/account/password` });
  // Same message either way, so the form doesn't reveal who has an account.
  return { ok: "If that email has an account, a reset link is on its way." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
