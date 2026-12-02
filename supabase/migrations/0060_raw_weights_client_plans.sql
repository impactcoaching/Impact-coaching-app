-- 0060: one-off, switch every client's nutrition plan (live and draft) from cooked to raw weights
-- (Adam, 2 Dec 2026: "Yes, all client plans"). Run after 0059.
-- Same swaps as the templates: cooked chicken, rice, pasta, quinoa and lentils become their raw or dry versions,
-- grams worked out to keep the calories, rounded to 5 g. Day targets don't change.
-- Food diaries, logged history and saved meals are NOT touched (each logged entry keeps its own numbers).
-- Safe to run more than once (nothing cooked is left to change the second time).

update public.plan_meal_items i
set food_id = s.raw_id,
    grams = least(5000, greatest(5, round(i.grams * s.factor / 5) * 5))
from public.raw_weight_swaps() s
where i.food_id = s.cooked_id;

-- Check: should be 0.
-- select count(*) from public.plan_meal_items i join public.foods f on f.id = i.food_id where f.name ilike '%, cooked' or f.name ilike '%, grilled';
