"use server";

import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { IMPORT_COUNTRIES, OFF_FIELDS, OFF_PAGE_SIZE, offToRow, type CatalogueRow, type OffPage } from "@/lib/off-import";

const UA = "ImpactCoachingApp/1.0 (food catalogue import)";

/**
 * Load one page of a country's supermarket products from Open Food Facts into the food catalogue.
 * The coach's page calls this again and again (with a pause, as Open Food Facts allows about
 * 10 searches a minute) until it reaches the last page. Safe to run again: it updates in place.
 */
export async function importOffPage(country: string, page: number): Promise<{ page: number; pages: number; saved: number; error?: string }> {
  const { supabase } = await requireCoach();
  const c = z.enum(Object.keys(IMPORT_COUNTRIES) as [string, ...string[]]).safeParse(country);
  const p = z.number().int().min(1).max(1000).safeParse(page);
  if (!c.success || !p.success) return { page, pages: 0, saved: 0, error: "Something went wrong. Please try again." };

  const url =
    `https://world.openfoodfacts.org/api/v2/search?countries_tags_en=${IMPORT_COUNTRIES[c.data].off}` +
    `&states_tags=en:nutrition-facts-completed&sort_by=unique_scans_n&page_size=${OFF_PAGE_SIZE}&page=${p.data}&fields=${OFF_FIELDS}`;
  let j: OffPage;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(40000) });
    if (!res.ok) return { page, pages: 0, saved: 0, error: res.status === 429 || res.status === 503 ? "busy" : `Open Food Facts answered ${res.status}.` };
    j = (await res.json()) as OffPage;
  } catch (e) {
    return { page, pages: 0, saved: 0, error: (e as Error).name === "TimeoutError" ? "busy" : "Couldn't reach Open Food Facts." };
  }
  const pages = Math.ceil((j.count ?? 0) / OFF_PAGE_SIZE);

  const byCode = new Map<string, CatalogueRow>();
  for (const prod of j.products ?? []) {
    const r = offToRow(prod, c.data);
    if (r) byCode.set(r.source_id, r);
  }
  const rows = [...byCode.values()];
  if (rows.length) {
    // Keep any other countries a product is already listed for (e.g. sold in NZ and Australia).
    const { data: have } = await supabase.from("food_catalogue").select("source_id, countries").eq("source", "off").in("source_id", rows.map((r) => r.source_id));
    const prev = new Map((have ?? []).map((h) => [h.source_id as string, (h.countries as string[]) ?? []]));
    const now = new Date().toISOString();
    const upserts = rows.map((r) => ({ ...r, countries: [...new Set([...(prev.get(r.source_id) ?? []), ...r.countries])], updated_at: now }));
    const { error } = await supabase.from("food_catalogue").upsert(upserts, { onConflict: "source,source_id" });
    if (error) return { page, pages, saved: 0, error: error.code === "42P01" ? "Run SQL 0073 first." : "Couldn't save the foods. Please try again." };
  }
  return { page, pages, saved: rows.length };
}
