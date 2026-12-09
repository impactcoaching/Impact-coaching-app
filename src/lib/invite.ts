import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { INVITE_DAYS } from "./invite-days";

export { INVITE_DAYS };

/** A fresh invite: the token goes in the link, only its hash is stored (in the user's app_metadata, which only the server can write). */
export function newInvite(userId: string) {
  const secret = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString();
  return { token: `${userId}.${secret}`, meta: { invite_hash: hash(secret), invite_expires_at: expires } };
}

/** site: the coach's web address (siteOrigin() in lib/brand-server.ts). */
export function inviteUrl(token: string, site: string) {
  return `${site}/invite/${token}`;
}

export function splitToken(token: string): { userId: string; secret: string } | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,64})$/i.exec(token);
  return m ? { userId: m[1], secret: m[2] } : null;
}

/** True when the secret matches the stored hash and the link hasn't run out. */
export function inviteMatches(secret: string, meta: Record<string, unknown> | undefined) {
  const stored = typeof meta?.invite_hash === "string" ? meta.invite_hash : null;
  const expires = typeof meta?.invite_expires_at === "string" ? Date.parse(meta.invite_expires_at) : NaN;
  if (!stored || !(expires > Date.now())) return false;
  const a = Buffer.from(hash(secret), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function hash(s: string) {
  return createHash("sha256").update(s).digest("hex");
}
