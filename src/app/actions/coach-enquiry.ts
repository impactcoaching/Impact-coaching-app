"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { adminClient } from "@/lib/supabase/admin";
import { emailReady, sendEmail } from "@/lib/email";
import { getBrand } from "@/lib/brand-server";
import { CLIENT_BANDS } from "@/lib/coach-offer";

// A coach asks for a look at the app from /coaches. No one is signed in, so the enquiry is saved with the
// service key as a task on the coach's Tasks list (no new table), and emailed too when Resend is set up.

const Enquiry = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(160),
  instagram: z.string().trim().max(60).optional(),
  clients: z.enum(CLIENT_BANDS),
  current: z.string().trim().max(120).optional(),
  note: z.string().trim().max(1000).optional(),
});

export async function sendCoachEnquiry(form: FormData) {
  const { CONTACT_EMAIL, IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) redirect("/");
  // Bots fill every box; people never see this one.
  if (String(form.get("website") ?? "").trim()) redirect("/coaches?sent=1#ask");
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() ? v : undefined;
  };
  const d = Enquiry.safeParse({ name: get("name"), email: get("email"), instagram: get("instagram"), clients: get("clients"), current: get("current"), note: get("note") });
  if (!d.success) redirect("/coaches?error=form#ask");
  const e = d.data;
  const insta = e.instagram ? "@" + e.instagram.replace(/^@+/, "") : null;

  const lines = [
    `Name: ${e.name}`,
    `Email: ${e.email}`,
    insta ? `Instagram: ${insta}` : null,
    `Clients: ${e.clients}`,
    e.current ? `Uses now: ${e.current}` : null,
    e.note ? `Note: ${e.note}` : null,
  ].filter(Boolean) as string[];

  let saved = false;
  const admin = adminClient();
  if (admin) {
    // The platform owner's business (0078); before that, the first coach account.
    const { data: owner } = await admin.from("coaches").select("id").eq("is_owner", true).maybeSingle();
    const { data: coach } = owner ? { data: owner } : await admin.from("profiles").select("id").eq("role", "coach").order("created_at").limit(1).maybeSingle();
    if (coach) {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await admin.from("coach_tasks").insert({
        coach_id: coach.id,
        title: `Coach enquiry: ${e.name}${insta ? ` (${insta})` : ""}`.slice(0, 200),
        note: lines.join("\n").slice(0, 2000),
        due_on: today,
      });
      saved = !error;
    }
  }
  let emailed = false;
  if (emailReady()) {
    const r = await sendEmail(CONTACT_EMAIL, `Coach enquiry: ${e.name}`, `A coach asked for a look at the app.\n\n${lines.join("\n")}\n\nIt's on your Tasks list too.`);
    emailed = r.ok;
  }
  if (!saved && !emailed) redirect("/coaches?error=save#ask");
  redirect("/coaches?sent=1#ask");
}
