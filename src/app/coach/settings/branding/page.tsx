import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { DEFAULT_BRAND, PLATFORM_DOMAIN, type BrandRow } from "@/lib/brand";
import { BrandingForm } from "./BrandingForm";

export default async function BrandingSettings() {
  const { supabase, profile } = await requireCoach();
  const [brand, { data: row, error }] = await Promise.all([
    getBrand(),
    supabase
      .from("coaches")
      .select("id, is_owner, slug, custom_domain, brand_name, brand_short, wordmark, accent, coach_first_name, coach_full_name, pronoun, contact_email, currency, country, logo_url, icon_dir")
      .eq("id", profile.coach_id ?? "")
      .maybeSingle<BrandRow>(),
  ]);
  const ready = !error && !!row;
  const address = row?.custom_domain ?? (row?.slug && !row.is_owner ? `${row.slug}.${PLATFORM_DOMAIN}` : brand.SITE_DOMAIN);
  return (
    <>
      <Link href="/coach/settings" className="small">
        ← Settings
      </Link>
      <span className="eyebrow">Settings</span>
      <h1>
        Branding
        <span>what your clients see</span>
      </h1>
      {!ready ? <p className="alert">Run 0079_coach_branding.sql in Supabase to save these.</p> : null}
      <p className="muted small" style={{ margin: 0 }}>
        Your app lives at <b>{address}</b>. Leave a box blank to keep the default.
      </p>
      <BrandingForm row={row ?? null} defaults={row?.is_owner ? DEFAULT_BRAND : brand} disabled={!ready} />
    </>
  );
}
