import "server-only";
import type { adminClient } from "@/lib/supabase/admin";
import { inviteUrl, newInvite } from "@/lib/invite";

export type AddClientResult = { error?: string; id?: string; name?: string; link?: string };

type Admin = NonNullable<ReturnType<typeof adminClient>>;

/** Make one client's account (no password yet) in this coach's business, with an invite link to send them. */
export async function createInvited(admin: Admin, coachId: string | null | undefined, full_name: string, email: string, site: string, extraMeta: Record<string, unknown> = {}): Promise<AddClientResult> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    // coach_id: the new client joins this coach's business, not just the app's first coach (0078).
    user_metadata: { full_name, start: "apply", ...(coachId ? { coach_id: coachId } : {}), ...extraMeta },
    app_metadata: { added_by_coach: true },
  });
  if (error || !data.user) {
    if (error?.code === "email_exists" || /already/i.test(error?.message ?? "")) return { error: "That email already has an account. Look for them in your client list." };
    console.error("addClient", error);
    return { error: "Couldn't add them. Please try again." };
  }
  const invite = newInvite(data.user.id);
  const { error: metaErr } = await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { added_by_coach: true, ...invite.meta } });
  if (metaErr) {
    console.error("addClient invite", metaErr);
    return { id: data.user.id, name: full_name, error: "They're added, but the link didn't save. Open their profile and tap New invite link." };
  }
  return { id: data.user.id, name: full_name, link: inviteUrl(invite.token, site) };
}

