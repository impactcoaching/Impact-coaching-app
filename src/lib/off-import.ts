// Turning Open Food Facts products into food catalogue rows (SQL 0073), with sense checks.
// Used by the coach's "Update supermarket foods" button. Open Food Facts data is under the
// Open Database Licence (ODbL): the food picker shows the credit line.

export type CatalogueRow = {
  source: "off";
  source_id: string;
  name: string;
  brand: string | null;
  countries: string[];
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
  sodium_mg: number | null;
  serving_g: number | null;
  serving_name: string | null;
  barcode: string;
};

/** Countries the button can load, with their Open Food Facts country names. */
export const IMPORT_COUNTRIES: Record<string, { off: string; label: string }> = {
  NZ: { off: "new-zealand", label: "New Zealand" },
  AU: { off: "australia", label: "Australia" },
};

export const OFF_PAGE_SIZE = 250;
export const OFF_FIELDS = "code,product_name,product_name_en,brands,nutriments,serving_quantity,serving_size";

type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  serving_quantity?: number | string;
  serving_size?: string;
  nutriments?: Record<string, number | string | undefined>;
};

const num = (v: unknown) => {
  const x = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(x) ? x : null;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** A product with a full, believable nutrition panel, or null. */
export function offToRow(p: OffProduct, country: string): CatalogueRow | null {
  const code = String(p.code ?? "").replace(/\D/g, "");
  if (!/^\d{8,14}$/.test(code)) return null;
  const name = String(p.product_name_en || p.product_name || "").trim().replace(/\s+/g, " ");
  if (name.length < 2) return null;
  const nu = p.nutriments ?? {};
  let kcal = num(nu["energy-kcal_100g"]);
  const kj = num(nu["energy-kj_100g"]) ?? num(nu["energy_100g"]);
  if (kcal == null && kj != null) kcal = kj / 4.184;
  const pr = num(nu.proteins_100g);
  const c = num(nu.carbohydrates_100g);
  const f = num(nu.fat_100g);
  if (kcal == null || pr == null || c == null || f == null) return null;
  if (kcal < 0 || kcal > 950 || pr < 0 || c < 0 || f < 0 || pr > 100 || c > 100 || f > 100 || pr + c + f > 101) return null;
  const fib = num(nu.fiber_100g);
  // Energy should roughly match the macros (4/4/9, plus 2 per g fibre). Catches kJ typed in as kcal.
  const est = 4 * pr + 4 * c + 9 * f + 2 * (fib ?? 0);
  if (Math.abs(est - kcal) > Math.max(40, kcal * 0.3)) return null;
  const salt = num(nu.salt_100g);
  const sodium = num(nu.sodium_100g) ?? (salt != null ? salt / 2.5 : null);
  const serving = num(p.serving_quantity);
  const brand = p.brands ? String(p.brands).split(",")[0].trim().slice(0, 80) : "";
  return {
    source: "off",
    source_id: code,
    name: name.slice(0, 120),
    brand: brand || null,
    countries: [country],
    kcal: r1(kcal),
    protein_g: r1(pr),
    carbs_g: r1(c),
    fat_g: r1(f),
    fibre_g: fib != null && fib >= 0 && fib <= 100 ? r1(fib) : null,
    sodium_mg: sodium != null && sodium >= 0 && sodium < 40 ? Math.round(sodium * 1000) : null,
    serving_g: serving && serving > 0 && serving < 2000 ? r1(serving) : null,
    serving_name: p.serving_size ? String(p.serving_size).slice(0, 40) : null,
    barcode: code,
  };
}

export type OffPage = { products: OffProduct[]; count: number };
