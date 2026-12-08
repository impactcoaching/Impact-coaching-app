"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hashBackupCode, newBackupCodes, normaliseBackupCode, signInLevel } from "@/lib/mfa";
import { homeFor, type Profile } from "@/lib/auth";

/** Fresh backup codes, shown once. Only straight after a code has been entered (the database checks too). */
export async function makeBackupCodes(): Promise<{ codes?: string[]; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." };
  if ((await signInLevel(supabase)) !== "aal2") return { error: "Enter a code from your authenticator app first." };
  const codes = newBackupCodes();
  const { error } = await supabase.rpc("mfa_set_backup_codes", { hashes: codes.map(hashBackupCode) });
  if (error) {
    if (/function|does not exist|schema cache/i.test(error.message)) return { error: "Run 0076_two_step_sign_in.sql in Supabase, then try again." };
    return { error: "Couldn't make backup codes. Try again." };
  }
  return { codes };
}

/** Two-step sign-in turned off: the old backup codes go too. */
export async function clearBackupCodes(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("mfa_clear_backup_codes");
}

export type BackupState = { error?: string } | undefined;

/** Signed in with the password but no phone: a backup code turns two-step sign-in off so they can set it up again. */
export async function redeemBackupCode(_: BackupState, form: FormData): Promise<BackupState> {
  const code = normaliseBackupCode(String(form.get("code") ?? ""));
  if (code.length !== 10) return { error: "Backup codes are 10 letters and numbers, like ABCDE-23456." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.rpc("mfa_use_backup_code", { code_hash: hashBackupCode(code) });
  if (error) return { error: "That didn't work. Try again in a moment." };
  if (data === "locked") return { error: "Too many wrong codes. Try again in an hour." };
  if (data !== "ok") return { error: "That code isn't right, or it's been used." };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  redirect(profile?.role === "coach" ? "/coach/settings?twostep=reset#two-step" : profile ? homeFor(profile) : "/");
}
