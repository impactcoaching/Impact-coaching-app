-- 0056: clients choose the days they usually train, and their sessions are put on those days so the same muscles
-- aren't trained two days running (Adam, 2 Dec 2026 NZ).
--
-- client_intake.train_days: the weekdays they usually train (1 Monday .. 7 Sunday). Asked at sign-up, changed on the
-- client's Train page or Home card, or by Adam on their Training page.
-- arrange_week(): puts each session of the live programme on one of those days, so sessions that share muscles are
-- never on back-to-back days if that can be helped. Abs, cardio and mobility don't count. Ties keep the programme's
-- own order. Sunday to Monday counts as back to back.
-- swap_full_upper_lower(): an auto-given 3-day non-competitor plan is three full body sessions, which always clash on
-- back-to-back days. It keeps Full body A and swaps the other two for Upper A and Lower A from the same 4-day plan.
-- At sign-up (trial or self-guided) the swap happens on its own; for everyone else Adam taps it.
-- Nutrition: the live plan's "Training day" and "Rest day" follow the new days, as in assign_trial.
--
-- Needs 0016, 0040, 0043, 0044 and 0055. Safe to run more than once. Nothing changes for anyone until they pick their days.

alter table public.client_intake add column if not exists train_days smallint[];
alter table public.client_intake drop constraint if exists client_intake_train_days_valid;
alter table public.client_intake add constraint client_intake_train_days_valid
  check (train_days is null or train_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]);

-- How much two sessions train the same muscles: shared working sets, plus half the smaller leg total (quads one day
-- and glutes the next is still legs two days running).
create or replace function public.session_overlap(a uuid, b uuid) returns numeric
language sql stable security definer set search_path = public as $$
  with m as (
    select we.workout_id as w, e.muscle as mu, sum(we.work_sets)::numeric as s
    from workout_exercises we join exercises e on e.id = we.exercise_id
    where we.workout_id in (a, b) and coalesce(e.muscle, '') not in ('Core', 'Cardio', 'Mobility', 'Full body', '')
    group by 1, 2),
  x as (select mu, s from m where w = a),
  y as (select mu, s from m where w = b),
  lx as (select sum(s) as s from x where mu in ('Quads', 'Hamstrings', 'Glutes', 'Calves')),
  ly as (select sum(s) as s from y where mu in ('Quads', 'Hamstrings', 'Glutes', 'Calves'))
  select coalesce((select sum(least(x.s, y.s)) from x join y using (mu)), 0)
       + coalesce((select 0.5 * least(coalesce(lx.s, 0), coalesce(ly.s, 0)) from lx, ly), 0);
$$;
revoke all on function public.session_overlap(uuid, uuid) from public, anon, authenticated;

-- Puts the programme's sessions on the given days. Returns how much still overlaps on back-to-back days (0 = none).
-- Sessions are the workouts with days set (a workout on two days counts twice); if none have days, every workout.
-- "Any day" extras (like the Arm blaster) stay any day. More sessions than days: the last ones become any day.
create or replace function public.arrange_week(prog uuid, days int[]) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  ses uuid[];
  n int;
  k int;
  ov numeric[];
  best int[];
  score numeric;
  any_days boolean;
  i int;
  j int;
  w record;
  pos int := 0;
  num int := 0;
begin
  days := array(select distinct d from unnest(coalesce(days, '{}')) d where d between 1 and 7 order by d);
  k := cardinality(days);
  if prog is null or k = 0 then return null; end if;
  select exists (select 1 from workouts where programme_id = prog and not draft and cardinality(weekdays) > 0) into any_days;
  ses := array(select wk.id from workouts wk, generate_series(1, greatest(1, cardinality(wk.weekdays))) g
               where wk.programme_id = prog and not wk.draft and (not any_days or cardinality(wk.weekdays) > 0)
               order by wk.position, wk.id, g);
  n := cardinality(ses);
  if n = 0 or n > 7 then return null; end if;

  ov := array_fill(0::numeric, array[n, n]);
  for i in 1 .. n loop
    for j in 1 .. n loop
      ov[i][j] := public.session_overlap(ses[i], ses[j]);
    end loop;
  end loop;

  -- Every way of putting the sessions on the days (at most 5,040), least overlap first, then closest to their order.
  with recursive r(a, z) as (
    select array[]::int[], 0
    union all
    select r.a || d, r.z + (d = 0)::int
    from r, unnest(days || 0) d
    where cardinality(r.a) < n and (d = 0 or d <> all (r.a)) and r.z + (d = 0)::int <= greatest(0, n - k)
  ), c as (
    select a from r where cardinality(a) = n
  )
  select c.a,
         (select coalesce(sum(ov[p][q]), 0) from generate_subscripts(c.a, 1) p, generate_subscripts(c.a, 1) q
           where c.a[p] <> 0 and c.a[q] = c.a[p] % 7 + 1)
    into best, score
  from c
  order by 2, array(select case when x = 0 then 8 else x end from unnest(c.a) with ordinality u(x, o) order by o)
  limit 1;

  for i in 1 .. n loop
    update workouts set weekdays = '{}' where id = ses[i];
  end loop;
  for i in 1 .. n loop
    if best[i] <> 0 then
      update workouts set weekdays = (select array_agg(distinct d order by d) from unnest(weekdays || best[i]::smallint) d) where id = ses[i];
    end if;
  end loop;

  -- In week order, and "Day 2: ..." names numbered to match.
  for w in select wk.id, wk.name, cardinality(wk.weekdays) > 0 as has_day from workouts wk
           where wk.programme_id = prog and not wk.draft
           order by (case when wk.id = any (ses) and cardinality(wk.weekdays) > 0 then wk.weekdays[1] else 8 end),
                    (wk.id = any (ses)) desc, wk.position, wk.id loop
    if w.name ~ '^Day [0-9]+: ' then num := num + 1; end if;
    update workouts set position = pos,
      name = case when w.name ~ '^Day [0-9]+: ' then regexp_replace(w.name, '^Day [0-9]+: ', 'Day ' || num || ': ') else w.name end
      where id = w.id;
    pos := pos + 1;
  end loop;
  return score;
end $$;
revoke all on function public.arrange_week(uuid, int[]) from public, anon, authenticated;

-- An auto-given 3-day non-competitor plan: keep Full body A, swap the other two for Upper A and Lower A from the same
-- 4-day plan (same goal, gym or home). Their extra sets for chosen areas, sore-area swaps and the 15-set cap apply as
-- at sign-up. Past logs are kept. Returns false if the plan isn't one of those.
create or replace function public.swap_full_upper_lower(prog uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  p record;
  t4 record;
  fb uuid[];
  w jsonb;
  x jsonb;
  ex_id uuid;
  ex_muscle text;
  xpos int;
  boost text[];
  keep text[];
  sore text[];
  kit text[];
  idx int;
begin
  select * into p from programmes where id = prog;
  if not found or p.template_name is null
     or p.template_name !~ '^(Women|Men): (Fat loss|Build muscle|Strength and fitness), 3 days(, home)?$' then
    return false;
  end if;
  fb := array(select id from workouts where programme_id = prog and not draft and name ~* 'full body' order by position, id);
  if cardinality(fb) < 3 then return false; end if;
  select * into t4 from templates where kind = 'training' and name = replace(p.template_name, ', 3 days', ', 4 days');
  if not found or jsonb_array_length(coalesce(t4.body->'workouts', '[]')) < 2 then return false; end if;

  -- Full body A stays; swap the other two.
  fb := array(select id from workouts where id = any (fb) order by (name ~* 'full body a') desc, position, id);
  select array(select mus from unnest(coalesce(i.focus_areas, '{}')) area, unnest(case area
      when 'shoulders' then array['Shoulders'] when 'chest' then array['Chest'] when 'back' then array['Back']
      when 'arms' then array['Arms', 'Biceps', 'Triceps', 'Forearms'] when 'abs' then array['Core'] when 'glutes' then array['Glutes']
      when 'legs' then array['Quads', 'Hamstrings'] when 'calves' then array['Calves']
      else '{}'::text[] end) mus), coalesce(i.injury_areas, '{}')
    into boost, sore from client_intake i where i.client_id = p.client_id;
  keep := coalesce(boost, '{}');
  select g.equipment into kit from gyms g where g.client_id = p.client_id order by g.is_main desc, g.created_at limit 1;

  for idx in 1 .. 2 loop
    w := t4.body->'workouts'->(idx - 1);
    delete from workout_exercises where workout_id = fb[idx + 1];
    update workouts set name = coalesce(w->>'name', case idx when 1 then 'Upper A' else 'Lower A' end) where id = fb[idx + 1];
    xpos := 0;
    for x in select * from jsonb_array_elements(coalesce(w->'exercises', '[]'::jsonb)) loop
      select id, muscle into ex_id, ex_muscle from exercises where lower(name) = lower(x->>'exercise') limit 1;
      continue when ex_id is null;
      insert into workout_exercises (workout_id, client_id, exercise_id, position, linked_to_previous, warmup_sets, work_sets,
          reps_type, reps_min, reps_max, tempo, effort_type, effort_value, rest_seconds, intensifier, intensifier_on, film_set, notes)
        values (fb[idx + 1], p.client_id, ex_id, xpos, xpos > 0 and coalesce((x->>'linked_to_previous')::boolean, false),
          coalesce((x->>'warmup_sets')::int, 0),
          coalesce((x->>'work_sets')::int, 3) + case when ex_muscle = any (coalesce(boost, '{}')) and coalesce((x->>'work_sets')::int, 3) < 5 then 1 else 0 end,
          coalesce(x->>'reps_type', 'range'),
          (x->>'reps_min')::int, (x->>'reps_max')::int, x->>'tempo', coalesce(x->>'effort_type', 'RIR'), x->>'effort_value',
          coalesce((x->>'rest_seconds')::int, 90), nullif(x->'intensifier', 'null'::jsonb), coalesce(x->>'intensifier_on', 'last'),
          (x->>'film_set')::int, x->>'notes');
      xpos := xpos + 1;
    end loop;
    perform public.swap_for_injuries(fb[idx + 1], coalesce(sore, '{}'), kit);
    perform public.trim_workout_sets(fb[idx + 1], keep, 15);
  end loop;
  return true;
end $$;
revoke all on function public.swap_full_upper_lower(uuid) from public, anon, authenticated;

-- Arranges the client's live programme on their days (swapping to Full body, Upper, Lower when allowed and needed),
-- then lines up their nutrition plan's training and rest days.
create or replace function public.fit_week(cid uuid, can_swap boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  days int[];
  prog uuid;
  sc numeric;
  swapped boolean := false;
  td smallint[];
  plan uuid;
begin
  select train_days into days from client_intake where client_id = cid;
  if days is null or cardinality(days) = 0 then return jsonb_build_object('skipped', 'no_days'); end if;
  select id into prog from programmes where client_id = cid and is_live and not coalesce(client_made, false)
    order by created_at desc limit 1;
  if prog is null then return jsonb_build_object('skipped', 'no_programme'); end if;
  sc := public.arrange_week(prog, days);
  if coalesce(sc, 0) > 0 and can_swap then
    swapped := public.swap_full_upper_lower(prog);
    if swapped then sc := public.arrange_week(prog, days); end if;
  end if;

  td := array(select distinct d from workouts w, unnest(w.weekdays) d where w.programme_id = prog and not w.draft order by 1);
  select id into plan from nutrition_plans where client_id = cid and is_live order by created_at desc limit 1;
  if plan is not null and cardinality(td) > 0 then
    update day_types set weekdays = td where plan_id = plan and not client_made and name = 'Training day';
    update day_types set weekdays = array(select d::smallint from generate_series(1, 7) d where d <> all (td) order by d)
      where plan_id = plan and not client_made and name = 'Rest day';
  end if;
  return jsonb_build_object('clash', sc, 'swapped', swapped);
end $$;
revoke all on function public.fit_week(uuid, boolean) from public, anon, authenticated;

create or replace function public.clean_days(days int[]) returns smallint[]
language sql immutable as $$
  select coalesce(array_agg(distinct d::smallint order by d::smallint), '{}') from unnest(coalesce(days, '{}')) d where d between 1 and 7;
$$;

-- Client: save my days (sign-up step, Train page, Home card). Plans given automatically can swap to Full body, Upper,
-- Lower; Adam's own programmes only move days.
create or replace function public.set_my_train_days(days int[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d smallint[] := public.clean_days(days);
  st text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if cardinality(d) = 0 then raise exception 'Pick at least one day'; end if;
  update client_intake set train_days = d, days_per_week = cardinality(d) where client_id = me;
  if not found then raise exception 'Finish the sign-up questions first'; end if;
  select status::text into st from profiles where id = me;
  return public.fit_week(me, st in ('trial', 'self_guided')
    and exists (select 1 from programmes where client_id = me and is_live and template_name is not null));
end $$;
revoke all on function public.set_my_train_days(int[]) from public, anon;
grant execute on function public.set_my_train_days(int[]) to authenticated;

-- Sign-up: after start_trial() / start_self_guided(), put the new plan on the days they picked.
create or replace function public.fit_my_week() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  st text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select status::text into st from profiles where id = me;
  return public.fit_week(me, st in ('trial', 'self_guided'));
end $$;
revoke all on function public.fit_my_week() from public, anon;
grant execute on function public.fit_my_week() to authenticated;

-- Adam: set a client's days (and, if he taps it, swap to Full body, Upper, Lower).
create or replace function public.coach_set_train_days(client uuid, days int[], swap boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d smallint[] := public.clean_days(days);
begin
  if not public.is_coach() then raise exception 'Only the coach can do this'; end if;
  if cardinality(d) = 0 then raise exception 'Pick at least one day'; end if;
  update client_intake set train_days = d, days_per_week = cardinality(d) where client_id = client;
  if not found then raise exception 'They haven''t finished the sign-up questions yet'; end if;
  return public.fit_week(client, swap);
end $$;
revoke all on function public.coach_set_train_days(uuid, int[], boolean) from public, anon;
grant execute on function public.coach_set_train_days(uuid, int[], boolean) to authenticated;

-- Re-pick plan (coach): after Adam copies a template onto a client, put it on their days.
create or replace function public.coach_fit_week(client uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coach() then raise exception 'Only the coach can do this'; end if;
  return public.fit_week(client, false);
end $$;
revoke all on function public.coach_fit_week(uuid) from public, anon;
grant execute on function public.coach_fit_week(uuid) to authenticated;
