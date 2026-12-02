-- 0059: raw weights in the ready-made nutrition plans (Adam, 2 Dec 2026).
-- Adam always writes plans in raw (or dry) weights, but some template menus used cooked portions.
--   1. foods.cooked_ratio: grams cooked per gram raw or dry, so the app can show "roughly X g cooked".
--   2. Raw or dry versions of the cooked foods the templates used (basmati and brown rice, quinoa, lentils).
--   3. Library templates: each cooked food swapped for its raw or dry version, grams worked out so the
--      calories stay the same (macros move by a gram or two), rounded to 5 g.
-- Client plans are changed by 0060 (separate, so it can be run on its own). Food diaries are never touched:
-- each logged entry keeps its own numbers. Never sets water or sodium. Safe to run more than once.

-- 1. The column. Empty = eaten as weighed (oats, potatoes, fruit, shakes...).
alter table public.foods add column if not exists cooked_ratio numeric(4,2) check (cooked_ratio > 0 and cooked_ratio < 10);

-- 2. New dry foods. Per 100 g dry, typical values (USDA/CoFID), carbs excluding fibre as on UK labels.
insert into public.foods (name, kcal, protein_g, carbs_g, fat_g, fibre_g, sodium_mg, source, food_group, diet)
select v.name, v.kcal, v.p, v.c, v.f, v.fib, v.na, 'generic', 'carb', 'vegan'
from (values
  ('Basmati rice, dry', 350, 8.5, 77.0, 0.6, 1.0, 1),
  ('Brown rice, dry', 360, 7.9, 73.7, 2.9, 3.5, 5),
  ('Quinoa, dry', 368, 14.1, 57.2, 6.1, 7.0, 5),
  ('Lentils, dry (red)', 340, 24.5, 52.5, 1.1, 10.7, 6)
) as v(name, kcal, p, c, f, fib, na)
where not exists (select 1 from public.foods x where x.owner_id is null and lower(x.name) = lower(v.name));
update public.foods set food_group = 'legume' where owner_id is null and name = 'Lentils, dry (red)';

-- 3. Cooked weight per gram raw or dry. Rice, pasta, quinoa and lentils match the app's own cooked entries,
-- so "roughly X g cooked" lines up with the old cooked portions. Meat and fish lose about 20-30% cooking.
update public.foods f set cooked_ratio = r.ratio
from (values
  ('Chicken breast, raw, skinless', 0.70), ('Chicken thigh, raw, skinless', 0.70), ('Turkey mince, 5% fat, raw', 0.70),
  ('Beef mince, 5% fat, raw', 0.70), ('Beef mince, 10% fat, raw', 0.70), ('Beef steak, sirloin, raw', 0.75),
  ('Pork loin steak, raw', 0.75), ('Lamb mince, raw', 0.70), ('Bacon medallions, raw', 0.70),
  ('Salmon fillet, raw', 0.80), ('Cod fillet, raw', 0.80), ('White fish (hoki/basa), raw', 0.80),
  ('White rice, dry', 2.70), ('Basmati rice, dry', 2.50), ('Brown rice, dry', 2.90), ('Pasta, dry', 2.25),
  ('Couscous, dry', 2.50), ('Quinoa, dry', 3.00), ('Lentils, dry (red)', 3.00)
) as r(name, ratio)
where f.owner_id is null and lower(f.name) = lower(r.name);

-- 4. Which cooked food becomes which raw food, and the grams factor (same calories).
create or replace function public.raw_weight_swaps()
returns table (cooked_id uuid, cooked_name text, raw_id uuid, raw_name text, factor numeric)
language sql stable set search_path = public as $$
  select c.id, c.name, r.id, r.name, c.kcal / r.kcal
  from (values
    ('Chicken breast, grilled', 'Chicken breast, raw, skinless'),
    ('White rice, cooked', 'White rice, dry'),
    ('Basmati rice, cooked', 'Basmati rice, dry'),
    ('Brown rice, cooked', 'Brown rice, dry'),
    ('Pasta, cooked', 'Pasta, dry'),
    ('Quinoa, cooked', 'Quinoa, dry'),
    ('Lentils, cooked', 'Lentils, dry (red)')
  ) as m(cooked, raw)
  join lateral (select * from public.foods where owner_id is null and lower(name) = lower(m.cooked) order by created_at limit 1) c on true
  join lateral (select * from public.foods where owner_id is null and lower(name) = lower(m.raw) order by created_at limit 1) r on true;
$$;
revoke all on function public.raw_weight_swaps() from public, anon, authenticated;

-- Rewrites one template's meal items ({food, grams}).
create or replace function public.raw_weight_body(body jsonb)
returns jsonb language sql stable set search_path = public as $$
  select case when jsonb_typeof(body->'day_types') <> 'array' then body else
    jsonb_set(body, '{day_types}', coalesce((
      select jsonb_agg(
        case when jsonb_typeof(d->'meals') <> 'array' then d else
          jsonb_set(d, '{meals}', coalesce((
            select jsonb_agg(
              case when jsonb_typeof(m->'items') <> 'array' then m else
                jsonb_set(m, '{items}', coalesce((
                  select jsonb_agg(
                    case when s.raw_name is null then it
                    else it || jsonb_build_object('food', s.raw_name,
                                                  'grams', greatest(5, round((it->>'grams')::numeric * s.factor / 5) * 5))
                    end order by io)
                  from jsonb_array_elements(m->'items') with ordinality as x(it, io)
                  left join public.raw_weight_swaps() s on lower(s.cooked_name) = lower(it->>'food')
                ), '[]'::jsonb))
              end order by mo)
            from jsonb_array_elements(d->'meals') with ordinality as y(m, mo)
          ), '[]'::jsonb))
        end order by dor)
      from jsonb_array_elements(body->'day_types') with ordinality as z(d, dor)
    ), '[]'::jsonb))
  end;
$$;
revoke all on function public.raw_weight_body(jsonb) from public, anon, authenticated;

update public.templates t
set body = public.raw_weight_body(t.body)
where t.kind = 'nutrition'
  and exists (select 1 from public.raw_weight_swaps() s where t.body::text ilike '%"' || s.cooked_name || '"%');

-- Check: should be 0.
-- select count(*) from public.templates where kind = 'nutrition' and (body::text ilike '%, cooked"%' or body::text ilike '%grilled"%');
