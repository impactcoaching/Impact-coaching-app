-- Tidy the notes that came with the ready-made nutrition plans (Adam, 30 Nov 2026):
--   * no general note at the top of the client's Nutrition page ("Eat roughly the same each day..." /
--     "You have three weekly menus..."),
--   * no "Swap: ..." notes inside meals (clients tap Swap for recommended swaps instead),
--   * post-workout: "as close to finishing your workout as possible", not "within an hour or so".
-- Changes the Library templates and every client plan copied from them. Notes Adam wrote himself are left alone.
-- Safe to run more than once.

-- 1. Library templates (the plan lives in body as JSON).
update public.templates
set body = body - 'notes'
where kind = 'nutrition'
  and (body->>'notes' like 'Eat roughly the same each day%' or body->>'notes' like 'You have three weekly menus%');

update public.templates
set body = replace(
      replace(
        regexp_replace(
          replace(body::text, 'Post-workout meal within an hour or so of training.', 'Have your post-workout meal as close to finishing your workout as possible.'),
          '\s*Swap: [^"]*', '', 'g'),
        'Within an hour or so of training.', 'Have this as close to finishing your workout as possible.'),
      '"notes": ""', '"notes": null')::jsonb
where kind = 'nutrition'
  and (body::text like '%Swap: %' or body::text like '%an hour or so of training%');

-- 2. Client plans.
update public.nutrition_plans
set notes = null
where notes like 'Eat roughly the same each day%' or notes like 'You have three weekly menus%';

update public.day_types
set notes = 'Have your post-workout meal as close to finishing your workout as possible.'
where notes = 'Post-workout meal within an hour or so of training.';

update public.plan_meals
set notes = nullif(
      replace(trim(regexp_replace(notes, '\s*Swap:.*$', '')), 'Within an hour or so of training.', 'Have this as close to finishing your workout as possible.'),
      '')
where notes like '%Swap:%' or notes like '%Within an hour or so of training.%';
