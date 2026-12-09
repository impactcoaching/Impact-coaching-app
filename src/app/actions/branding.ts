"use server";

// A coach's own branding (0079_coach_branding.sql): names, colour, contact email, logo and app icon.
// Row level security only lets a coach change their own business's row, and the database trigger stops them
// changing their web address or status; this checks the values and clears the cached brand.
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { BRAND_TAG } from "@/lib/brand-server";
import { CURRENCIES } from "@/lib/brand";

export type BrandingState = { ok?: string; error?: string } | null;

const blank = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const schema = z.object({
  brand_name: blank(60),
  brand_short: blank(20),
  wordmark: blank(16),
  accent: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^#[0-9a-f]{6}$/.test(v), "Pick a colour")
    .nullable()
    .optional(),
  coach_first_name: blank(40),
  coach_full_name: blank(80),
  pronoun: z.enum(["", "he", "she"]).transform((v) => (v === "" ? null : v)).optional(),
  contact_email: blank(120).refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "That email doesn't look right"),
  currency: z.enum(["", ...CURRENCIES]).transform((v) => (v === "" ? null : v)).optional(),
  country: blank(60),
  logo_url: blank(400),
  icon_dir: blank(400),
});

/** Files must be in this coach's own folder of the brand bucket, so nobody can point their app at someone else's site. */
function ownFile(v: string | null | undefined, coachId: string) {
  if (!v) return true;
  const base = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "")}/storage/v1/object/public/brand/${coachId}/`;
  return v.startsWith(base) && !v.includes("..");
}

export async function saveBranding(_: BrandingState, form: FormData): Promise<BrandingState> {
  const { supabase, profile } = await requireCoach();
  const coachId = profile.coach_id;
  if (!coachId) return { error: "Your account isn't linked to a business yet. Please get in touch." };
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!ownFile(d.logo_url, coachId) || !ownFile(d.icon_dir, coachId)) return { error: "That logo didn't upload properly. Please pick it again." };
  if (d.contact_email) d.contact_email = d.contact_email.toLowerCase();
  if (d.wordmark) d.wordmark = d.wordmark.toUpperCase();

  const { data, error } = await supabase.from("coaches").update(d).eq("id", coachId).select("id");
  if (error?.code === "42703" || error?.code === "PGRST204") return { error: "Run 0079_coach_branding.sql in Supabase first, then try again." };
  if (error) return { error: "Couldn't save that. Please try again." };
  if (!data?.length) return { error: "Couldn't save that. Please sign out and in again, then try once more." };

  revalidateTag(BRAND_TAG);
  revalidatePath("/", "layout");
  return { ok: "Saved. Your clients see the new look next time they open the app." };
}
