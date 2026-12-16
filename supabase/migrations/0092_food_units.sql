-- 0092: count whole foods in units (Adam, 15 Dec 2026).
-- Eggs, slices of bread, bananas, rice cakes and the like now show as "2 large eggs (110 g)" instead of grams alone.
--   1. foods.unit_name: what one of them is called ("large egg", "slice"). serving_g is one unit's weight.
--   2. Units for the app's own everyday foods.
--   3. The platform owner's nutrition templates: amounts of those foods rounded to whole units
--      (half units for bananas, bagels, wraps, scoops, bars, apples and oranges), so a menu reads "3 slices", not 130 g.
-- Client plans and food diaries are not changed: they show "about 1½ bananas (160 g)" where the grams aren't a whole number.
-- Never sets water or sodium. Safe to run more than once. Main database only.

-- 1. The column. Empty = weighed in grams.
alter table public.foods add column if not exists unit_name text check (unit_name is null or length(unit_name) between 1 and 30);

-- 2. The everyday foods, by name. g = edible weight of one (eggs without the shell, bananas peeled).
create or replace function pg_temp.unit_foods()
returns table (name text, unit text, g numeric, step numeric)
language sql immutable as $$
  select * from (values
    ('Egg, whole', 'large egg', 55::numeric, 1::numeric),
    ('Wholemeal bread', 'slice', 40, 1),
    ('White bread', 'slice', 40, 1),
    ('Sourdough bread', 'slice', 50, 1),
    ('Bagel, plain', 'bagel', 85, 0.5),
    ('Wrap, white', 'wrap', 62, 0.5),
    ('Rice cakes', 'rice cake', 8, 1),
    ('Weet-Bix / Weetabix', 'biscuit', 19, 1),
    ('Banana', 'medium banana', 100, 0.5),
    ('Apple', 'medium apple', 150, 0.5),
    ('Orange', 'medium orange', 140, 0.5),
    ('Kiwifruit', 'kiwifruit', 75, 1),
    ('Dates, dried', 'date', 8, 1),
    ('Whey protein powder', 'scoop', 30, 0.5),
    ('Protein bar (typical)', 'bar', 60, 0.5),
    ('Ham, sliced', 'slice', 15, 1),
    ('Bacon medallions, raw', 'medallion', 15, 1)
  ) as v(name, unit, g, step);
$$;

update public.foods f
set unit_name = u.unit, serving_g = u.g, serving_name = '1 ' || u.unit
from pg_temp.unit_foods() u
where f.owner_id is null and f.source = 'generic' and lower(f.name) = lower(u.name);

-- A box of 6 large eggs, for the shopping list.
update public.foods set pack_g = 330
where owner_id is null and source = 'generic' and name = 'Egg, whole' and pack_name = 'box of 6';

-- 3. Templates. Items are {food, grams}; meals may also hold options, each with its own items.
create or replace function pg_temp.unit_items(items jsonb)
returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(
    case when u.g is null or coalesce(jsonb_typeof(it->'grams'), '') <> 'number' then it
    else it || jsonb_build_object('grams', greatest(u.step, round((it->>'grams')::numeric / u.g / u.step) * u.step) * u.g)
    end order by io), '[]'::jsonb)
  from jsonb_array_elements(items) with ordinality as x(it, io)
  left join pg_temp.unit_foods() u on lower(u.name) = lower(it->>'food');
$$;

create or replace function pg_temp.unit_meal(m jsonb)
returns jsonb language sql stable as $$
  select case when jsonb_typeof(m) <> 'object' then m else
    m
    || case when jsonb_typeof(m->'items') = 'array' then jsonb_build_object('items', pg_temp.unit_items(m->'items')) else '{}'::jsonb end
    || case when jsonb_typeof(m->'options') = 'array' then jsonb_build_object('options', (
         select coalesce(jsonb_agg(
           case when jsonb_typeof(o) = 'object' and jsonb_typeof(o->'items') = 'array'
                then o || jsonb_build_object('items', pg_temp.unit_items(o->'items')) else o end order by oo), '[]'::jsonb)
         from jsonb_array_elements(m->'options') with ordinality as z(o, oo))) else '{}'::jsonb end
  end;
$$;

create or replace function pg_temp.unit_body(body jsonb)
returns jsonb language sql stable as $$
  select case when jsonb_typeof(body->'day_types') <> 'array' then body else
    jsonb_set(body, '{day_types}', coalesce((
      select jsonb_agg(
        case when jsonb_typeof(d->'meals') <> 'array' then d else
          jsonb_set(d, '{meals}', coalesce((
            select jsonb_agg(pg_temp.unit_meal(m) order by mo)
            from jsonb_array_elements(d->'meals') with ordinality as y(m, mo)
          ), '[]'::jsonb))
        end order by dor)
      from jsonb_array_elements(body->'day_types') with ordinality as w(d, dor)
    ), '[]'::jsonb))
  end;
$$;

-- Only the platform owner's templates (other coaches' own templates are theirs to change).
update public.templates t
set body = pg_temp.unit_body(t.body)
where t.kind = 'nutrition'
  and (t.coach_id is null or t.coach_id = (select id from public.coaches where is_owner))
  and exists (select 1 from pg_temp.unit_foods() u where t.body::text ilike '%"' || u.name || '"%')
  and pg_temp.unit_body(t.body) is distinct from t.body;

-- Check: everyday foods with units (should be 17).
-- select name, unit_name, serving_g from public.foods where unit_name is not null and source = 'generic' order by name;
