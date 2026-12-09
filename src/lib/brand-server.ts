// Which coach business this request is for, worked out from the web address, and that coach's brand.
// Server only. Client components get the same Brand from components/BrandProvider.tsx.
import { cache } from "react";
import { headers } from "next/headers";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { coachFromHost, makeBrand, type Brand, type BrandRow } from "@/lib/brand";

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
