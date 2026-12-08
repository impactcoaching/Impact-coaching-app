import { requireCoach } from "@/lib/auth";
import { LibraryTabs } from "@/components/LibraryTabs";
import { IMPORT_COUNTRIES } from "@/lib/off-import";
import { CatalogueImport } from "./CatalogueImport";

export const maxDuration = 60;

export default async function FoodsLibraryPage() {
  const { supabase } = await requireCoach();
  const count = async (source: string, country?: string) => {
    let q = supabase.from("food_catalogue").select("id", { count: "exact", head: true }).eq("source", source);
    if (country) q = q.contains("countries", [country]);
    const { count: n, error } = await q;
    return error ? null : (n ?? 0);
  };
  const [shared, offNz, offAu, foodfiles, latest] = await Promise.all([
    supabase.from("foods").select("id", { count: "exact", head: true }).is("owner_id", null),
    count("off", "NZ"),
    count("off", "AU"),
    count("foodfiles"),
    supabase.from("food_catalogue").select("updated_at").eq("source", "off").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const ready = offNz != null;
  const last = latest.data?.updated_at ? new Date(latest.data.updated_at as string).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <>
      <span className="eyebrow">Library</span>
      <h1>
        Foods
        <span>what clients can search</span>
      </h1>
      <LibraryTabs active="foods" />
      <div className="card" style={{ display: "grid", gap: 10 }}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="chip">{shared.count ?? 0} app foods</span>
          {ready ? (
            <>
              <span className="chip">{offNz} NZ supermarket</span>
              {offAu ? <span className="chip">{offAu} Australian supermarket</span> : null}
              <span className="chip">{foodfiles ?? 0} NZ everyday (FOODfiles)</span>
            </>
          ) : null}
        </div>
        {ready ? (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Products with a full nutrition panel from Open Food Facts, sense-checked. Clients see their own country&apos;s first.
              {last ? ` Last updated ${last}.` : ""}
            </p>
            <CatalogueImport countries={Object.entries(IMPORT_COUNTRIES).map(([code, c]) => ({ code, label: c.label }))} />
          </>
        ) : (
          <p className="alert small" style={{ margin: 0 }}>
            Run SQL 0073 in Supabase first, then come back here.
          </p>
        )}
      </div>
    </>
  );
}
