-- 0025: five more kinds of kit on the sign-up list (Adam, 29 Nov 2026).
-- New keys: glutekick (glute kickback machine), calf (calf raise machine), rowmachine (seated row machine),
-- assist (assisted pull-up machine), crosstrainer (cross trainer). The list itself lives in src/lib/options.ts.
-- Safe to run more than once.

-- 1. A library exercise for each new machine. Existing ones (and any Adam has added or edited) are left alone.
insert into public.exercises (name, muscle, equipment) values
  ('Machine glute kickback', 'Glutes', '{glutekick}'),
  ('Standing calf raise machine', 'Calves', '{calf}'),
  ('Machine seated row', 'Back', '{rowmachine}'),
  ('Assisted pull-up machine', 'Back', '{assist}')
on conflict (name) do nothing;

-- 2. The seated calf raise machine is its own machine, not the leg press.
update public.exercises set equipment = '{calf}'
where name = 'Seated calf raise machine' and equipment = '{legpress}';

-- 3. Gyms set up as "Big commercial gym" had every item ticked, so give them the new ones too.
update public.gyms
set equipment = array(select distinct unnest(equipment || array['glutekick', 'calf', 'rowmachine', 'assist', 'crosstrainer']))
where preset = 'big';
