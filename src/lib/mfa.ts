// Two-step sign-in (authenticator app codes). See supabase/migrations/0076_two_step_sign_in.sql.
// Asked only on a new phone or computer, or after signing out: once a code is entered, that sign-in
// stays at the second step (aal2) through token refreshes until the person signs out.
import { createHash, randomInt } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Has this person turned on two-step sign-in? Uses the user from getUser, so it's current. */
export function hasTwoStep(user: Pick<User, "factors">) {
  return (user.factors ?? []).some((f) => f.status === "verified" && f.factor_type === "totp");
}

/** The level of this sign-in, read from the token in the cookie (no network). Call after getUser has checked it. */
export async function signInLevel(supabase: Supa): Promise<"aal1" | "aal2" | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { aal?: string };
    return payload.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return null;
  }
}

/** True when the person has two-step sign-in on but hasn't entered a code on this device yet. */
export async function needsSecondStep(supabase: Supa, user: Pick<User, "factors">) {
  if (!hasTwoStep(user)) return false;
  return (await signInLevel(supabase)) !== "aal2";
}

/** Where to send someone who still needs to enter their code, coming back to `next` afterwards. */
export function verifyPath(next?: string | null) {
  const safe = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : null;
  return safe ? `/login/verify?next=${encodeURIComponent(safe)}` : "/login/verify";
}

// Backup codes: 10 characters from an alphabet with no look-alikes, shown as XXXXX-XXXXX.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newBackupCodes(n = 8) {
  return Array.from({ length: n }, () => {
    let s = "";
    for (let i = 0; i < 10; i++) s += ALPHABET[randomInt(ALPHABET.length)];
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
}

export function normaliseBackupCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashBackupCode(code: string) {
  return createHash("sha256").update(`impact-mfa:${normaliseBackupCode(code)}`).digest("hex");
}
