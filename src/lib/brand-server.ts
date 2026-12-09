// Which coach business this request is for, worked out from the web address, and that coach's brand.
// Server only. Client components get the same Brand from components/BrandProvider.tsx.
import { cache } from "react";
import { headers } from "next/headers";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { PLATFORM_DOMAIN, coachFromHost, makeBrand, type Brand, type BrandRow } from "@/lib/brand";

/** Tag to clear (revalidateTag) when a coach saves their branding. */
export const BRAND_TAG = "brand";

// Branding is public and changes rarely, so it is kept for 5 minutes (or until a coach saves) instead of
// asking the database on every page: from New Zealand that's a trip to London saved each time.
const loadRow = unstable_cache(
  async (slug: string | null, domain: string | null): Promise<BrandRow | null> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("coach_brand", { p_slug: slug, p_domain: domain });
    // Before 0079 is run there's no such function: the build settings decide, as before.
    if (error || !Array.isArray(data) || !data.length) return null;
    return data[0] as BrandRow;
  },
  ["coach-brand"],
  { revalidate: 300, tags: [BRAND_TAG] },
);

/** The web address this request came in on. */
export async function requestHost() {
  const h = await headers();
  return h.get("x-forwarded-host") ?? h.get("host");
}

/** This request's coach brand. Cached for the request, so call it as often as you like. */
export const getBrand = cache(async function getBrand(): Promise<Brand> {
  const { slug, domain } = coachFromHost(await requestHost());
  return makeBrand(await loadRow(slug, domain));
});

/**
 * The web address to send people back to (sign-up and reset emails, invite links, Stripe): the one they're
 * using, when it's one of ours. Each coach's clients stay on their coach's address. Anything else gets
 * NEXT_PUBLIC_SITE_URL, so a forged Host header can't point a link somewhere else.
 */
export async function siteOrigin() {
  const fallback = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const host = (await requestHost())?.toLowerCase().trim() ?? "";
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(host)) return fallback;
  if (/^localhost(:\d+)?$/.test(host)) return `http://${host}`;
  const bare = host.replace(/^www\./, "");
  if (bare === PLATFORM_DOMAIN || /^[a-z0-9-]+\.vercel\.app$/.test(host)) return `https://${host}`;
  const { slug, domain } = coachFromHost(host);
  const brand = await getBrand();
  // A slug or own domain only counts once a coach has it, so made-up addresses aren't trusted.
  if ((slug || domain) && brand.COACH_ID && brand.SITE_DOMAIN.toLowerCase() === (domain ?? `${slug}.${PLATFORM_DOMAIN}`)) return `https://${host}`;
  return fallback;
}
