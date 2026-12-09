// The platform owner's admin screen (0081). Server only.
import { redirect } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { hasTwoStep } from "@/lib/mfa";
import { adminClient } from "@/lib/supabase/admin";
import { coachAccess, shortDate } from "@/lib/coach-billing";

export type AdminCoach = {
  id: string;
  name: string;
  slug: string | null;
  custom_domain: string | null;
  is_owner: boolean;
  status: string;
  billing_status: string | null;
  /** month or year (0083). */
  billing_interval?: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  past_due_since: string | null;
  cancel_at_period_end: boolean;
  created_at: string;
  client_cap: number;
  ai_enabled: boolean;
  admin_features: Record<string, boolean>;
  admin_note: string | null;
  brand_name: string | null;
  coach_full_name: string | null;
  contact_email: string | null;
  clients: number;
  signups: number;
};

/** Only the platform owner's coaches, and only with two-step sign-in on. `ready` is false before 0081 is run. */
export async function requireAdmin() {
  const ctx = await requireCoach();
  const { data: isAdmin } = await ctx.supabase.rpc("is_platform_admin");
  if (isAdmin !== true) redirect("/coach");
  return { ...ctx, twoStep: hasTwoStep(ctx.user) };
}

export async function loadAdminCoaches(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]): Promise<{ rows: AdminCoach[]; ready: boolean }> {
  const { data, error } = await supabase.rpc("admin_coaches");
  if (error) return { rows: [], ready: false };
  return { rows: (data ?? []) as AdminCoach[], ready: true };
}

/** Writes one line to the audit log. Never throws: a failed log line mustn't undo the change. */
export async function audit(actor: string, coachId: string | null, action: string, detail: Record<string, unknown> = {}) {
  const db = adminClient();
  if (!db) return;
  const { error } = await db.from("admin_audit").insert({ actor, coach_id: coachId, action, detail });
  if (error) console.error("[admin-audit]", error);
}

/** Where a business's app lives, for links on the admin screen. */
export function addressOf(c: Pick<AdminCoach, "custom_domain" | "slug" | "is_owner">, platform: string) {
  if (c.custom_domain) return c.custom_domain;
  if (c.is_owner || !c.slug) return platform;
  return `${c.slug}.${platform}`;
}

/** One short label for where a business stands. */
export function coachState(c: AdminCoach): { label: string; tone: "" | "pink" | "warn" } {
  if (c.is_owner) return { label: "Owner", tone: "pink" };
  if (c.status === "paused") return { label: "Paused", tone: "warn" };
  if (c.status === "cancelled" || c.billing_status === "canceled") return { label: "Cancelled", tone: "" };
  if (!c.billing_status) return { label: "No card yet", tone: "warn" };
  if (c.billing_status === "trialing") return { label: `Free until ${shortDate(c.trial_ends_at)}`, tone: "" };
  if (c.billing_status === "active") return { label: c.cancel_at_period_end ? `Ends ${shortDate(c.current_period_end)}` : "Paying", tone: "pink" };
  const access = coachAccess(c);
  if (access === "grace") return { label: "Payment failed", tone: "warn" };
  return { label: "Read only", tone: "warn" };
}
