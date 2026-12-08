"""Builds SQL 0074 (NZ FOODfiles generic foods) for the food catalogue (SQL 0073).

    python3 -I scripts/build-foodfiles.py "<unpacked folder>/New Zealand FOODfiles 2024"

FOODfiles comes as a Windows installer from foodcomposition.co.nz; unpack it with msiextract.
Licence (foodcomposition.co.nz/terms): royalty free, may be used in a product or service, must
credit Plant & Food Research and the Ministry of Health, and the data must not be modified.
So names (the published Short Food Name) and values go in exactly as published; the only
addition is cooked_ratio, our own column for "roughly X g cooked" (raw weights, SQL 0059).
"""
import csv, re, sys, os, datetime

root = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else "supabase/migrations"
data = list(csv.reader(open(os.path.join(root, "Principal files/ASCII Text Files/Standard/Standard DATA.AP"), encoding="utf-8-sig"), delimiter="~"))
names = list(csv.reader(open(os.path.join(root, "Supporting files/ASCII Text Files/NAME.FT"), encoding="utf-8-sig"), delimiter="~"))
head = data[1]
col = {h.strip(): i for i, h in enumerate(head)}
short = {r[0]: (r[2].strip() or r[1].strip()) for r in names[2:] if r and r[0] != "FoodID"}

def val(r, name):
    v = r[col[name]].strip() if col[name] < len(r) else ""
    try:
        return float(v)
    except ValueError:
        return None

def ratio(fid, n):
    s = n.lower()
    if re.search(r"\bboiled|fried|baked|roasted|prepared|cooked|grilled|sauce|instant|nugget|crumbed|battered|fingers|cake", s):
        return None
    if fid[0] == "K" and s.endswith("raw"):
        return 0.80  # fish
    if fid[0] == "M" and s.endswith("raw") and not re.search(r"^[a-z ]+, ((separable |intramuscular |subcutaneous |intermuscular )?(soft |hard )?fat|skin)\b|, fat, |(?<!& )(?<!and )separable (soft |hard )?fat, raw$|offal|liver|kidney|heart|corned|bacon|ham\b|tripe|testes|brain|tongue|sweetbread", s):
        return 0.70 if re.search(r"mince|chicken|turkey", s) else 0.75
    if fid[0] == "E":
        if s.startswith("rice, brown") and ("raw" in s or "dry" in s): return 2.90
        if s.startswith("rice, white") and ("raw" in s or "dry" in s): return 2.70
        if s.startswith("pasta, ") and s.endswith("dry"): return 2.25
        if s.startswith("couscous") and s.endswith("dry"): return 2.50
        if s.startswith("quinoa") and "uncooked" in s: return 3.00
    if s.startswith("lentil") and re.search(r"dried, raw|, dry$", s):
        return 3.00
    return None

q = lambda v: "null" if v is None else (str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
r1 = lambda x: None if x is None else round(x, 1)

rows = []
for r in data[2:]:
    if not r or r[0] in ("FoodID", "") or r[0] not in short:
        continue
    kcal = val(r, "Energy, total metabolisable (kcal)")
    p = val(r, "Protein, total; calculated from total nitrogen")
    f = val(r, "Fat, total")
    c = val(r, "Available carbohydrates by weight")
    if c is None:
        c = val(r, "Available carbohydrate by difference")
    if kcal is None or p is None or f is None or c is None:
        continue
    name = short[r[0]]
    rows.append((r[0], name, r1(kcal), r1(p), r1(c), r1(f), r1(val(r, "Fibre, total dietary")), r1(val(r, "Sodium")), ratio(r[0], name)))

per = 1500
parts = (len(rows) + per - 1) // per
for i in range(parts):
    chunk = rows[i * per:(i + 1) * per]
    lines = [f"('foodfiles',{q(a)},{q(n)},null,'{{NZ}}',{k},{p},{c},{f},{q(fi)},{q(na)},{q(cr)})" for a, n, k, p, c, f, fi, na, cr in chunk]
    sql = f"""-- 0074 part {i + 1} of {parts}: NZ everyday foods from New Zealand FOODfiles 2024, {len(chunk)} foods.
-- (c) The New Zealand Institute for Plant & Food Research Limited and the Ministry of Health (New Zealand), 2024.
-- Names and values as published (per 100 g edible portion); cooked_ratio is the app's own addition.
-- Built {datetime.date.today()} by scripts/build-foodfiles.py. Needs 0073 first. Safe to re-run.
-- Run on BOTH databases (Impact and the coach trial copy).
insert into public.food_catalogue (source, source_id, name, brand, countries, kcal, protein_g, carbs_g, fat_g, fibre_g, sodium_mg, cooked_ratio)
values
""" + ",\n".join(lines) + """
on conflict (source, source_id) do update set
  name = excluded.name, countries = excluded.countries, kcal = excluded.kcal, protein_g = excluded.protein_g,
  carbs_g = excluded.carbs_g, fat_g = excluded.fat_g, fibre_g = excluded.fibre_g, sodium_mg = excluded.sodium_mg,
  cooked_ratio = excluded.cooked_ratio, updated_at = now();
"""
    path = os.path.join(out, f"0074_foodfiles_nz_part{i + 1}.sql")
    open(path, "w").write(sql)
    print(path, len(chunk), f"{len(sql) // 1024} KB")
print("foods:", len(rows), "with cooked_ratio:", sum(1 for x in rows if x[8]))
