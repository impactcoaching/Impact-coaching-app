-- Self-guided check-ins: "Anything you're not happy with or would like to change?" (Adam, 1 Dec 2026 NZ).
-- Separate Workouts and Nutrition sections of set choices. Each one changes the plan straight away by a fixed rule
-- (no AI, nothing waits on Adam), is listed under "What's changed", and the latest one can be undone.
--
--   Workouts:  swap an exercise · a new sore area (0044 swaps) · shorter sessions (12 sets) · days a week / gym or home
--   Nutrition: swap a food I don't like · too hungry (adds veg) · more or fewer meals · I eat differently now
--   Plus an optional "Anything else?" note for Adam to read whenever he likes. Nothing needs a reply.
--
-- Only Adam's auto-given plans change (programmes and nutrition plans with a template_name); clients' own workouts and
-- own days have their own builders. Calories, water and sodium are never set here.
-- Needs 0039-0044. Safe to run more than once.

create table if not exists public.sg_plan_changes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  area text not null check (area in ('training', 'nutrition')),
  kind text not null,
  summary text not null,
  undo jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sg_plan_changes_client on public.sg_plan_changes (client_id, created_at desc);
alter table public.sg_plan_changes enable row level security;
drop policy if exists "sg plan changes: client reads own, coach reads all" on public.sg_plan_changes;
create policy "sg plan changes: client reads own, coach reads all" on public.sg_plan_changes for select
  using (client_id = auth.uid() or public.is_coach());
grant select on public.sg_plan_changes to authenticated;

-- ---------- helpers ----------
create or replace function public.sg_client() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and status::text = 'self_guided') then
    raise exception 'Only self-guided clients can change their plan here' using errcode = '42501';
  end if;
  if not public.can_add() then
    raise exception 'Your subscription isn''t active' using errcode = '42501';
  end if;
  return auth.uid();
end $$;
revoke all on function public.sg_client() from public, anon, authenticated;

create or replace function public.sg_programme(me uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from programmes where client_id = me and is_live and template_name is not null and not coalesce(client_made, false)
  order by created_at desc limit 1;
$$;
revoke all on function public.sg_programme(uuid) from public, anon, authenticated;

create or replace function public.sg_plan(me uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from nutrition_plans where client_id = me and is_live order by created_at desc limit 1;
$$;
revoke all on function public.sg_plan(uuid) from public, anon, authenticated;

create or replace function public.sg_snap_training(prog uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(we)), '[]') from workout_exercises we join workouts w on w.id = we.workout_id where w.programme_id = prog;
$$;
revoke all on function public.sg_snap_training(uuid) from public, anon, authenticated;

create or replace function public.sg_snap_nutrition(plan uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'days', (select coalesce(jsonb_agg(d.id), '[]') from day_types d where d.plan_id = plan and not d.client_made),
    'meals', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from plan_meals m join day_types d on d.id = m.day_type_id where d.plan_id = plan and not d.client_made),
    'items', (select coalesce(jsonb_agg(to_jsonb(it)), '[]') from plan_meal_items it join plan_meals m on m.id = it.meal_id join day_types d on d.id = m.day_type_id
              where d.plan_id = plan and not d.client_made));
$$;
revoke all on function public.sg_snap_nutrition(uuid) from public, anon, authenticated;

-- Set meals to change? (A macros-only plan has none.)
create or replace function public.sg_has_meals(plan uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if plan is null or not exists (select 1 from plan_meals m join day_types d on d.id = m.day_type_id where d.plan_id = plan and not d.client_made) then
    raise exception 'Your plan works on daily targets rather than set meals, so there are no meals to change. Swap foods in your diary any day.' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.sg_has_meals(uuid) from public, anon, authenticated;

create or replace function public.sg_log(me uuid, area text, kind text, summary text, undo jsonb) returns text
language sql security definer set search_path = public as $$
  insert into sg_plan_changes (client_id, area, kind, summary, undo) values (me, area, kind, summary, undo) returning summary;
$$;
revoke all on function public.sg_log(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- Training and rest days in the live nutrition plan follow the days the programme is on (as in assign_trial).
create or replace function public.sg_match_days(me uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  td int[];
begin
  select coalesce(array_agg(distinct d), '{}') into td
    from workouts w join programmes p on p.id = w.programme_id, unnest(w.weekdays) d
    where p.id = public.sg_programme(me);
  if cardinality(td) = 0 then return; end if;
  update day_types set weekdays = (select array_agg(distinct d order by d) from unnest(td) d)
    where plan_id = public.sg_plan(me) and not client_made and name = 'Training day';
  update day_types set weekdays = (select coalesce(array_agg(d order by d), '{}') from generate_series(1, 7) d where d <> all (td))
    where plan_id = public.sg_plan(me) and not client_made and name = 'Rest day';
end $$;
revoke all on function public.sg_match_days(uuid) from public, anon, authenticated;

-- ---------- workouts ----------

-- Up to 3 swaps for one exercise: the same muscle, kit they have, not in that workout already, and not loading a sore
-- area. Exercises Adam uses in his programmes come first.
create or replace function public.sg_swap_options(we_id uuid)
returns table (id uuid, name text, equipment text[])
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  kit text[];
  bad text[];
begin
  select we.workout_id, e.muscle, e.id as ex_id, e.name, e.equipment as kit_used into r
    from workout_exercises we join exercises e on e.id = we.exercise_id join workouts w on w.id = we.workout_id
    where we.id = we_id and w.programme_id = public.sg_programme(me);
  if not found then return; end if;
  select g.equipment into kit from gyms g where g.client_id = me order by g.is_main desc, g.created_at limit 1;
  select coalesce(array_agg(distinct a), '{}') into bad
    from client_intake i, public.injury_rules() x, unnest(x.avoid) a where i.client_id = me and x.area = any(i.injury_areas);
  return query
    with used as (
      select distinct lower(x->>'exercise') as n
      from templates t, jsonb_array_elements(coalesce(t.body->'workouts', '[]')) w, jsonb_array_elements(coalesce(w->'exercises', '[]')) x
      where t.kind = 'training')
    select e.id, e.name, e.equipment from exercises e
    where e.muscle = r.muscle and e.id <> r.ex_id
      and (kit is null or coalesce(e.equipment, '{}') <@ kit)
      and lower(e.name) <> all(bad)
      and not exists (select 1 from workout_exercises o where o.workout_id = r.workout_id and o.exercise_id = e.id)
    -- Like for like first (a machine for a machine), then the ones Adam programmes.
    order by (coalesce(e.equipment, '{}') && coalesce(r.kit_used, '{}')) desc, exists (select 1 from used where used.n = lower(e.name)) desc, e.name
    limit 3;
end $$;
revoke all on function public.sg_swap_options(uuid) from public, anon;
grant execute on function public.sg_swap_options(uuid) to authenticated;

-- Swap an exercise everywhere it appears in their programme. Sets, reps and rest stay the same.
create or replace function public.sg_swap_exercise(we_id uuid, to_ex uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  prog uuid := public.sg_programme(me);
  from_ex uuid;
  from_name text;
  to_name text;
  snap jsonb;
begin
  select we.exercise_id, e.name into from_ex, from_name from workout_exercises we join exercises e on e.id = we.exercise_id join workouts w on w.id = we.workout_id
    where we.id = we_id and w.programme_id = prog;
  if not found then raise exception 'That exercise isn''t in your programme'; end if;
  if not exists (select 1 from public.sg_swap_options(we_id) o where o.id = to_ex) then raise exception 'Pick one of the swaps offered'; end if;
  select name into to_name from exercises where id = to_ex;
  snap := public.sg_snap_training(prog);
  update workout_exercises we set exercise_id = to_ex, swap_exercise_id = null, notes = null
    from workouts w where w.id = we.workout_id and w.programme_id = prog and we.exercise_id = from_ex;
  return public.sg_log(me, 'training', 'swap_exercise', from_name || ' is now ' || to_name || '.', jsonb_build_object('programme', prog, 'rows', snap));
end $$;
revoke all on function public.sg_swap_exercise(uuid, uuid) from public, anon;
grant execute on function public.sg_swap_exercise(uuid, uuid) to authenticated;

-- A new sore area: the 0044 injury swaps run on their programme.
create or replace function public.sg_add_sore_area(area text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  prog uuid := public.sg_programme(me);
  snap jsonb;
  before text[];
  changed int;
  label text := case area when 'lower_back' then 'lower back' when 'wrists' then 'wrists and elbows' else area end;
begin
  if area not in ('knees', 'lower_back', 'shoulders', 'hips', 'wrists') then raise exception 'Unknown area'; end if;
  if prog is null then raise exception 'No programme to change'; end if;
  select injury_areas into before from client_intake where client_id = me;
  snap := public.sg_snap_training(prog);
  update client_intake set injury_areas = array(select distinct a from unnest(coalesce(injury_areas, '{}') || area) a) where client_id = me;
  perform public.trim_given_programme(me);
  select count(*) into changed from jsonb_array_elements(snap) s
    where not exists (select 1 from workout_exercises we where we.id = (s->>'id')::uuid and we.exercise_id = (s->>'exercise_id')::uuid);
  return public.sg_log(me, 'training', 'sore_area',
    case when changed = 0 then 'Noted your ' || label || '. Nothing in your programme loads it, so nothing needed to change.'
         else changed || ' exercise' || case when changed = 1 then '' else 's' end || ' swapped for your ' || label || '.' end,
    jsonb_build_object('programme', prog, 'rows', snap, 'injury_areas', to_jsonb(coalesce(before, '{}'))));
end $$;
revoke all on function public.sg_add_sore_area(text) from public, anon;
grant execute on function public.sg_add_sore_area(text) to authenticated;

-- Sessions take too long: every session comes down to Adam's typical 12 working sets.
create or replace function public.sg_shorter_sessions() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  prog uuid := public.sg_programme(me);
  snap jsonb;
  w record;
  keep text[];
begin
  if prog is null then raise exception 'No programme to change'; end if;
  snap := public.sg_snap_training(prog);
  select array(select mus from unnest(coalesce(i.focus_areas, '{}')) a, unnest(case a
      when 'shoulders' then array['Shoulders'] when 'chest' then array['Chest'] when 'back' then array['Back']
      when 'arms' then array['Arms'] when 'abs' then array['Core'] when 'glutes' then array['Glutes']
      when 'legs' then array['Quads', 'Hamstrings'] when 'calves' then array['Calves'] else '{}'::text[] end) mus)
    into keep from client_intake i where i.client_id = me;
  for w in select id from workouts where programme_id = prog loop
    perform public.trim_workout_sets(w.id, coalesce(keep, '{}'), 12);
  end loop;
  return public.sg_log(me, 'training', 'shorter', 'Sessions are shorter now: no more than 12 working sets each.', jsonb_build_object('programme', prog, 'rows', snap));
end $$;
revoke all on function public.sg_shorter_sessions() from public, anon;
grant execute on function public.sg_shorter_sessions() to authenticated;

-- Days a week (3 to 6) and, for non-competitors, gym or home: the matching version of Adam's programme.
-- The old one is kept (not live), so their logged workouts stay and undo puts it back.
create or replace function public.sg_change_programme(days int, place text default null, kit_now text[] default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  old_prog uuid := public.sg_programme(me);
  i record;
  g record;
  old_days jsonb;
  new_prog uuid;
  new_name text;
  kit text[];
begin
  if days not between 3 and 6 then raise exception 'Pick 3 to 6 days'; end if;
  if place is not null and place not in ('gym', 'home') then raise exception 'Unknown place'; end if;
  select * into i from client_intake where client_id = me;
  select * into g from gyms where client_id = me order by is_main desc, created_at limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'weekdays', weekdays)), '[]') into old_days
    from day_types where plan_id = public.sg_plan(me) and not client_made;

  update programmes set is_live = false where id = old_prog;
  update client_intake set days_per_week = days where client_id = me;
  if place is not null and not coalesce(i.competes, false) then
    -- The app sends the kit for a big gym or a home set-up (lib/options.ts GYM_PRESETS).
    kit := array(select k from unnest(coalesce(kit_now, '{}')) k where k ~ '^[a-z0-9_]{1,30}$');
    if g.id is null then
      insert into gyms (client_id, name, preset, equipment, is_main) values (me, case place when 'home' then 'Home' else 'Gym' end, case place when 'home' then 'home' else 'big' end, kit, true);
    else
      update gyms set equipment = kit, preset = case place when 'home' then 'home' else 'big' end where id = g.id;
    end if;
  end if;

  perform public.assign_trial(me, true);
  new_prog := public.sg_programme(me);
  if new_prog is null then
    -- No version for that: the error undoes everything above.
    raise exception 'There isn''t a version of your programme for that yet, so it''s staying as it is' using errcode = 'P0002';
  end if;
  perform public.trim_given_programme(me);
  perform public.sg_match_days(me);
  select name into new_name from programmes where id = new_prog;
  return public.sg_log(me, 'training', 'programme', 'New programme: ' || new_name || '. Your logged workouts are all kept.',
    jsonb_build_object('old', old_prog, 'new', new_prog, 'days_per_week', i.days_per_week,
      'gym', case when g.id is null then null else jsonb_build_object('id', g.id, 'equipment', to_jsonb(g.equipment), 'preset', g.preset) end,
      'day_weekdays', old_days));
end $$;
revoke all on function public.sg_change_programme(int, text, text[]) from public, anon;
grant execute on function public.sg_change_programme(int, text, text[]) to authenticated;

-- ---------- nutrition ----------

-- Swap a food they don't like for another, everywhere in Adam's days. The app works out the swaps and the factor that
-- keeps the main macro the same (lib/nutrition.ts swapGrams), so grams = old grams x factor.
create or replace function public.sg_swap_food(from_food uuid, to_food uuid, factor numeric) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  plan uuid := public.sg_plan(me);
  snap jsonb;
  n int;
  a text;
  b text;
begin
  perform public.sg_has_meals(plan);
  if factor is null or factor < 0.1 or factor > 10 then raise exception 'That swap doesn''t look right'; end if;
  if not exists (select 1 from foods where id = to_food and (owner_id is null or owner_id = me)) then raise exception 'Unknown food'; end if;
  snap := public.sg_snap_nutrition(plan);
  update plan_meal_items it set food_id = to_food, grams = greatest(5, least(5000, round(it.grams * factor / 5) * 5))
    from plan_meals m join day_types d on d.id = m.day_type_id
    where m.id = it.meal_id and d.plan_id = plan and not d.client_made and it.food_id = from_food;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'That food isn''t in your plan'; end if;
  select name into a from foods where id = from_food;
  select name into b from foods where id = to_food;
  return public.sg_log(me, 'nutrition', 'swap_food', a || ' is now ' || b || ', with the grams worked out to match.', jsonb_build_object('plan', plan, 'snap', snap));
end $$;
revoke all on function public.sg_swap_food(uuid, uuid, numeric) from public, anon;
grant execute on function public.sg_swap_food(uuid, uuid, numeric) to authenticated;

-- Too hungry: 150 g of vegetables (about 40 kcal) added to the two biggest meals of each day that have none.
-- Lots of food for almost no calories. Their hunger score in the check-in already feeds the fortnightly rules.
create or replace function public.sg_too_hungry() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  plan uuid := public.sg_plan(me);
  snap jsonb;
  veg uuid;
  m record;
  n int := 0;
begin
  perform public.sg_has_meals(plan);
  select id into veg from foods where owner_id is null and food_group = 'veg'
    and lower(name) in ('frozen mixed veg', 'broccoli', 'mixed salad leaves', 'green beans') order by lower(name) = 'frozen mixed veg' desc, name limit 1;
  if veg is null then raise exception 'No vegetables in the food library'; end if;
  snap := public.sg_snap_nutrition(plan);
  for m in
    select id from (
      select pm.id, pm.day_type_id, row_number() over (partition by pm.day_type_id order by sum(it.grams * f.kcal / 100) desc) as rk
      from plan_meals pm join day_types d on d.id = pm.day_type_id
        join plan_meal_items it on it.meal_id = pm.id join foods f on f.id = it.food_id
      where d.plan_id = plan and not d.client_made
        and not exists (select 1 from plan_meal_items v join foods vf on vf.id = v.food_id where v.meal_id = pm.id and vf.food_group = 'veg')
      group by pm.id, pm.day_type_id) x
    where rk <= 2
  loop
    insert into plan_meal_items (meal_id, client_id, food_id, grams, position)
      values (m.id, me, veg, 150, (select count(*) from plan_meal_items where meal_id = m.id));
    n := n + 1;
  end loop;
  return public.sg_log(me, 'nutrition', 'hungry',
    case when n = 0 then 'Your meals already have veg in them. Try eating them slowly, and keep protein at every meal.'
         else 'Added vegetables to ' || n || ' meals: lots more food for about 40 kcal each.' end,
    jsonb_build_object('plan', plan, 'snap', snap));
end $$;
revoke all on function public.sg_too_hungry() from public, anon;
grant execute on function public.sg_too_hungry() to authenticated;

-- More meals: the biggest meal (not the last one of the day) is split in two. Fewer: the smallest meal (never the
-- before-bed one) joins the meal before it. Each day keeps exactly the same foods and totals.
create or replace function public.sg_meal_count(more boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  plan uuid := public.sg_plan(me);
  snap jsonb;
  d record;
  big record;
  prev uuid;
  new_m uuid;
  n int := 0;
begin
  perform public.sg_has_meals(plan);
  snap := public.sg_snap_nutrition(plan);
  for d in select id from day_types where plan_id = plan and not client_made loop
    if more then
      if (select count(*) from plan_meals where day_type_id = d.id) >= 6 then continue; end if;
      select pm.id, pm.position, pm.name into big from plan_meals pm
        left join plan_meal_items it on it.meal_id = pm.id left join foods f on f.id = it.food_id
        where pm.day_type_id = d.id and pm.position < (select max(position) from plan_meals where day_type_id = d.id)
        group by pm.id order by sum(coalesce(it.grams * f.kcal / 100, 0)) desc limit 1;
      continue when big.id is null;
      update plan_meals set position = position + 1 where day_type_id = d.id and position > big.position;
      insert into plan_meals (day_type_id, client_id, name, position, notes)
        values (d.id, me, 'Snack', big.position + 1, 'The second half of ' || big.name || '. Have it 2 to 3 hours later.') returning id into new_m;
      insert into plan_meal_items (meal_id, client_id, food_id, grams, position)
        select new_m, me, food_id, greatest(5, round(grams / 2 / 5) * 5), position from plan_meal_items where meal_id = big.id;
      update plan_meal_items set grams = greatest(5, grams - greatest(5, round(grams / 2 / 5) * 5)) where meal_id = big.id;
      n := n + 1;
    else
      if (select count(*) from plan_meals where day_type_id = d.id) <= 3 then continue; end if;
      select pm.id, pm.position, pm.name into big from plan_meals pm
        left join plan_meal_items it on it.meal_id = pm.id left join foods f on f.id = it.food_id
        where pm.day_type_id = d.id and pm.position > (select min(position) from plan_meals where day_type_id = d.id)
          and pm.position < (select max(position) from plan_meals where day_type_id = d.id)
        group by pm.id order by sum(coalesce(it.grams * f.kcal / 100, 0)) limit 1;
      continue when big.id is null;
      select id into prev from plan_meals where day_type_id = d.id and position < big.position order by position desc limit 1;
      update plan_meal_items set meal_id = prev, position = position + 100 where meal_id = big.id;
      delete from plan_meals where id = big.id;
      n := n + 1;
    end if;
  end loop;
  if n = 0 then
    raise exception '%', case when more then 'Your days already have as many meals as they can' else 'Your days are already down to 3 meals' end using errcode = 'P0002';
  end if;
  return public.sg_log(me, 'nutrition', 'meals',
    case when more then 'One more meal a day: your biggest meal is now split in two, with the same food overall.'
         else 'One less meal a day: your smallest meal has joined the one before it, with the same food overall.' end,
    jsonb_build_object('plan', plan, 'snap', snap));
end $$;
revoke all on function public.sg_meal_count(boolean) from public, anon;
grant execute on function public.sg_meal_count(boolean) to authenticated;

-- I eat differently now (everything, pescatarian, vegetarian, vegan): the matching version of Adam's plan. Their own
-- days move across. The app then scales it to the calories their reviews have got them to. Allergies and medical
-- notes still need Adam, so those keep the plan as it is.
create or replace function public.sg_change_diet(eats_now text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  old_plan uuid := public.sg_plan(me);
  old_eats text;
  new_plan uuid;
  own jsonb;
  r jsonb;
begin
  if eats_now not in ('everything', 'pescatarian', 'vegetarian', 'vegan') then raise exception 'Unknown diet'; end if;
  select eats into old_eats from client_intake where client_id = me;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'based_on', based_on)), '[]') into own from day_types where plan_id = old_plan and client_made;

  update nutrition_plans set is_live = false where id = old_plan;
  update client_intake set eats = eats_now where client_id = me;
  r := public.assign_trial(me, false);
  new_plan := public.sg_plan(me);
  if new_plan is null then
    -- The error undoes everything above.
    raise exception 'Your answers mention allergies or a medical note, so a new plan needs Adam. Your plan is staying as it is.' using errcode = 'P0002';
  end if;
  -- Their own days move across, now based on the nearest day of the new plan.
  update day_types o set plan_id = new_plan,
      based_on = (select n.id from day_types n where n.plan_id = new_plan and not n.client_made
                  order by abs(coalesce(n.kcal, 0) - coalesce(o.kcal, 0)), n.position limit 1)
    where o.plan_id = old_plan and o.client_made;
  perform public.sg_match_days(me);
  return public.sg_log(me, 'nutrition', 'diet', 'Your plan now suits a ' || case eats_now when 'everything' then 'everything-goes' else eats_now end || ' diet.',
    jsonb_build_object('old', old_plan, 'new', new_plan, 'eats', old_eats, 'own', own));
end $$;
revoke all on function public.sg_change_diet(text) from public, anon;
grant execute on function public.sg_change_diet(text) to authenticated;

-- "Anything else?": a note for Adam to read whenever he likes. Changes nothing.
create or replace function public.sg_note(area text, body text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
begin
  if area not in ('training', 'nutrition') or coalesce(btrim(body), '') = '' then raise exception 'Write a note first'; end if;
  return public.sg_log(me, area, 'note', left(btrim(body), 1000), null);
end $$;
revoke all on function public.sg_note(text, text) from public, anon;
grant execute on function public.sg_note(text, text) to authenticated;

-- ---------- undo the latest change ----------
create or replace function public.sg_undo_change(change uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.sg_client();
  c record;
  u jsonb;
begin
  select * into c from sg_plan_changes where id = change and client_id = me and undone_at is null and kind <> 'note';
  if not found then raise exception 'Nothing to undo'; end if;
  if exists (select 1 from sg_plan_changes where client_id = me and area = c.area and kind <> 'note' and undone_at is null and created_at > c.created_at) then
    raise exception 'Undo the newer change first';
  end if;
  -- A fortnightly review since then has changed the targets and the food in this plan, so it can't be put back.
  if exists (select 1 from sg_reviews where client_id = me and outcome <> 'no_change' and created_at > c.created_at) and c.area = 'nutrition' then
    raise exception 'Your targets have been reviewed since then, so this one can''t be undone' using errcode = 'P0002';
  end if;
  u := c.undo;

  if c.kind in ('swap_exercise', 'sore_area', 'shorter') then
    -- Rows put back as they were (same ids, so logged sets stay linked); rows added since go.
    delete from workout_exercises we using workouts w
      where w.id = we.workout_id and w.programme_id = (u->>'programme')::uuid
        and we.id not in (select (s->>'id')::uuid from jsonb_array_elements(u->'rows') s);
    insert into workout_exercises select * from jsonb_populate_recordset(null::workout_exercises, u->'rows')
      on conflict (id) do update set exercise_id = excluded.exercise_id, position = excluded.position, linked_to_previous = excluded.linked_to_previous,
        warmup_sets = excluded.warmup_sets, work_sets = excluded.work_sets, notes = excluded.notes, swap_exercise_id = excluded.swap_exercise_id;
    if c.kind = 'sore_area' then
      update client_intake set injury_areas = array(select jsonb_array_elements_text(u->'injury_areas')) where client_id = me;
    end if;
  elsif c.kind = 'programme' then
    update programmes set is_live = false where id = (u->>'new')::uuid and client_id = me;
    update programmes set is_live = true where id = (u->>'old')::uuid and client_id = me;
    update client_intake set days_per_week = (u->>'days_per_week')::int where client_id = me;
    if u->'gym' is not null and jsonb_typeof(u->'gym') = 'object' then
      update gyms set equipment = array(select jsonb_array_elements_text(u->'gym'->'equipment')), preset = u->'gym'->>'preset'
        where id = (u->'gym'->>'id')::uuid and client_id = me;
    end if;
    update day_types d set weekdays = array(select jsonb_array_elements_text(x->'weekdays'))::smallint[]
      from jsonb_array_elements(u->'day_weekdays') x where d.id = (x->>'id')::uuid and d.client_id = me;
  elsif c.kind in ('swap_food', 'hungry', 'meals') then
    delete from plan_meals m where m.client_id = me and m.day_type_id in (select (jsonb_array_elements_text(u->'snap'->'days'))::uuid);
    insert into plan_meals select * from jsonb_populate_recordset(null::plan_meals, u->'snap'->'meals');
    insert into plan_meal_items select * from jsonb_populate_recordset(null::plan_meal_items, u->'snap'->'items');
  elsif c.kind = 'diet' then
    update day_types o set plan_id = (u->>'old')::uuid, based_on = (x->>'based_on')::uuid
      from jsonb_array_elements(u->'own') x where o.id = (x->>'id')::uuid and o.client_id = me;
    update nutrition_plans set is_live = false where id = (u->>'new')::uuid and client_id = me;
    update nutrition_plans set is_live = true where id = (u->>'old')::uuid and client_id = me;
    update client_intake set eats = u->>'eats' where client_id = me;
  end if;
  update sg_plan_changes set undone_at = now() where id = c.id;
  return 'Undone: ' || c.summary;
end $$;
revoke all on function public.sg_undo_change(uuid) from public, anon;
grant execute on function public.sg_undo_change(uuid) to authenticated;
