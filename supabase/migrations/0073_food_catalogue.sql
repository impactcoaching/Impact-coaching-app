-- 0073: Food catalogue (NZ supermarket products and NZ generic foods).
--
-- A large, read-only list of foods that the food picker searches on the server, so the
-- app doesn't have to load thousands of foods into every page. When someone picks a food
-- from the catalogue it is copied into public.foods, exactly like an Open Food Facts result.
--
-- Sources (each needs the credit line shown in the food picker):
--   'off'       Open Food Facts, NZ products with a full nutrition panel. Open Database Licence (ODbL).
--   'foodfiles' NZ FOODfiles, (c) The New Zealand Institute for Plant & Food Research Limited and the
--               Ministry of Health. Royalty free; names and values must be kept as published.
--
-- Safe to re-run. Run on BOTH databases (Impact and the coach trial copy).
-- The data itself loads from the 0074 parts, which can also be re-run (they upsert).

create extension if not exists pg_trgm;

create table if not exists public.food_catalogue (
  id bigint generated always as identity primary key,
  source text not null check (source in ('off', 'foodfiles')),
  source_id text not null,                  -- barcode for 'off', FOODfiles food ID for 'foodfiles'
  name text not null,
  brand text,
  countries text[] not null default '{}',   -- e.g. {NZ}; empty = everywhere
  kcal numeric(6,1) not null,               -- all values per 100 g (or 100 ml)
  protein_g numeric(5,1) not null default 0,
  carbs_g numeric(5,1) not null default 0,
  fat_g numeric(5,1) not null default 0,
  fibre_g numeric(5,1),
  sodium_mg numeric(7,1),
  serving_g numeric(6,1),
  serving_name text,
  barcode text,
  cooked_ratio numeric(4,2) check (cooked_ratio > 0 and cooked_ratio < 10),  -- our own column (raw weights, SQL 0059)
  search text generated always as (lower(coalesce(brand, '') || ' ' || name)) stored,
  updated_at timestamptz not null default now(),
  unique (source, source_id)
);

create index if not exists food_catalogue_search on public.food_catalogue using gin (search gin_trgm_ops);
create index if not exists food_catalogue_barcode on public.food_catalogue (ltrim(barcode, '0')) where barcode is not null;

alter table public.food_catalogue enable row level security;
drop policy if exists "food_catalogue: signed in reads" on public.food_catalogue;
create policy "food_catalogue: signed in reads" on public.food_catalogue for select using (auth.uid() is not null);
drop policy if exists "food_catalogue: coach writes" on public.food_catalogue;
create policy "food_catalogue: coach writes" on public.food_catalogue for all using (public.is_coach()) with check (public.is_coach());

-- Picked catalogue foods are saved into foods with their source.
alter table public.foods drop constraint if exists foods_source_check;
alter table public.foods add constraint foods_source_check check (source in ('generic', 'coach', 'client', 'off', 'foodfiles'));

-- Search: every word must appear. Barcodes match with or without leading zeros.
-- The person's own country comes first, then closest match, then shorter names.
create or replace function public.search_food_catalogue(q text, country text default null, lim int default 30)
returns setof public.food_catalogue
language sql stable security invoker set search_path = public, extensions
as $$
  with t as (select lower(trim(q)) as q),
  w as (select array_agg('%' || x || '%') as pats from t, unnest(regexp_split_to_array(t.q, '\s+')) x where x <> '')
  select c.*
  from public.food_catalogue c, t, w
  where length(t.q) >= 2
    and (country is null or c.countries = '{}' or country = any (c.countries))
    and (
      case when t.q ~ '^[0-9 ]{8,14}$'
        then ltrim(c.barcode, '0') = ltrim(replace(t.q, ' ', ''), '0')
        else c.search like all (w.pats)
      end
    )
  order by (country is not null and country = any (c.countries)) desc,
           similarity(c.search, t.q) desc,
           length(c.name)
  limit least(greatest(lim, 1), 60);
$$;

grant execute on function public.search_food_catalogue(text, text, int) to authenticated;
