-- 0026: trial auto-assign says what it did, and Adam can give plans by hand (29 Nov 2026).
-- Replaces 0020 and 0022's functions; only needs 0013 and the templates (0018, 0019, 0021). What auto-assign gave each trial, or why it held back (a health answer, no height or weight,
-- a food or medical note, or a plan already there), is kept on their sign-up answers and shown on the Trials page.
-- Adam's "Give plans now" button gives whatever is missing. It never replaces a live programme or plan.
-- Safe to run more than once. Run the whole file in one go.

-- Also adds the columns from 0020, in case that file didn't finish (on the live database it hadn't, so every
-- trial's auto-assign failed quietly and fell back to starter workouts).
alter table public.client_intake add column if not exists focus text;          -- the area a competitor most wants to bring up
alter table public.programmes add column if not exists template_name text;     -- set when a template was given automatically
alter table public.nutrition_plans add column if not exists template_name text;
alter table public.client_intake add column if not exists auto_assign jsonb;   -- what auto-assign gave, or why not

-- The old one-argument version is replaced by the one below (start_trial still calls it the same way).
drop function if exists public.assign_trial(uuid);

-- ---------- pick and copy the templates for one trial client ----------
-- Internal: called by start_trial() and coach_assign_trial() only, never by a client directly.
create or replace function public.assign_trial(me uuid, coach_ok boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i record;
  t record;
  w jsonb;
  x jsonb;
  dt jsonb;
  m jsonb;
  it jsonb;
  cls text;
  days int;
  wd int[];
  train_days int[] := '{}';
  new_prog uuid;
  new_w uuid;
  new_plan uuid;
  new_dt uuid;
  new_m uuid;
  ex_id uuid;
  food uuid;
  pos int;
  xpos int;
  yrs numeric;
  tdee numeric;
  want numeric;
  band int;
  diet text;
  style text;
  got_training text;
  got_nutrition text;
  kit text[];
  nc text;
  have_t boolean := false;
  training_why text;
  nutrition_why text;
  result jsonb;
begin
  select * into i from public.client_intake where client_id = me;
  if not found then
    return jsonb_build_object('held', true, 'training_why', 'no_intake', 'nutrition_why', 'no_intake');
  end if;
  -- A yes to a health question is left for Adam, unless he's pressed "Give plans now" himself.
  if i.screening_flag and not coach_ok then
    result := jsonb_build_object('held', true, 'training_why', 'health', 'nutrition_why', 'health', 'at', now());
    update public.client_intake set auto_assign = result where client_id = me;
    return result;
  end if;

  -- Never add to what they already have: a live programme or plan (Adam's own, or one given before) stays as it is.
  if exists (select 1 from public.programmes where client_id = me and is_live) then
    training_why := 'has_one';
    -- Their nutrition training days still follow the programme they have.
    select coalesce(array_agg(distinct d), '{}') into train_days
      from public.workouts w join public.programmes p on p.id = w.programme_id, unnest(w.weekdays) d
      where p.client_id = me and p.is_live;
  end if;

  -- ----- training: the class programme for competitors, otherwise the non-competitor one -----
  if training_why is null and i.competes and i.division is not null then
    cls := case i.division
      when 'Bodybuilding' then case i.sex when 'female' then 'Women''s bodybuilding' when 'male' then 'Men''s bodybuilding' end
      when 'Fitness' then 'Figure'
      else i.division end;
    days := least(6, greatest(3, coalesce(i.days_per_week, 4)));
    select * into t from public.templates where kind = 'training' and name = cls || ': ' || coalesce(i.focus, '') || ', ' || days || ' days';
    if not found then
      -- No focus picked: the class's main focus area.
      select * into t from public.templates where kind = 'training' and name = cls || ': ' || case cls
        when 'Bikini' then 'Glutes' when 'Wellness' then 'Glutes' when 'Figure' then 'Shoulders'
        when 'Women''s physique' then 'Back' when 'Women''s bodybuilding' then 'Back' when 'Men''s physique' then 'Upper chest'
        when 'Classic physique' then 'Chest' when 'Men''s bodybuilding' then 'Back' else '' end || ', ' || days || ' days';
    end if;
    have_t := found;
  end if;
  if training_why is null and not have_t and i.sex is not null then
    days := least(6, greatest(3, coalesce(i.days_per_week, 3)));
    select coalesce(equipment, '{}') into kit from public.gyms where client_id = me order by is_main desc, created_at limit 1;
    nc := case i.sex when 'female' then 'Women' else 'Men' end || ': '
      || case i.goal when 'fat_loss' then 'Fat loss' when 'health' then 'Strength and fitness' when 'performance' then 'Strength and fitness'
           else 'Build muscle' end
      || ', ' || days || ' days'
      -- The full gym version needs the main machines; otherwise dumbbells, a bench and bands.
      || case when coalesce(kit, '{}') @> array['cable', 'pulldown', 'legpress', 'legcurl'] then '' else ', home' end;
    select * into t from public.templates where kind = 'training' and competitor = 'no' and name = nc;
    have_t := found;
  end if;
  if have_t then
      insert into public.programmes (client_id, name, notes, is_live, template_name)
        values (me, t.name, t.body->>'notes', true, t.name) returning id into new_prog;
      pos := 0;
      for w in select * from jsonb_array_elements(coalesce(t.body->'workouts', '[]'::jsonb)) loop
        wd := coalesce((select array_agg(v::int) from jsonb_array_elements_text(coalesce(w->'weekdays', '[]'::jsonb)) v), '{}');
        insert into public.workouts (programme_id, client_id, name, position, weekdays)
          values (new_prog, me, coalesce(w->>'name', 'Workout ' || (pos + 1)), pos, wd::smallint[]) returning id into new_w;
        train_days := train_days || wd;
        xpos := 0;
        for x in select * from jsonb_array_elements(coalesce(w->'exercises', '[]'::jsonb)) loop
          select id into ex_id from public.exercises where lower(name) = lower(x->>'exercise') limit 1;
          continue when ex_id is null;
          insert into public.workout_exercises (workout_id, client_id, exercise_id, position, linked_to_previous, warmup_sets, work_sets,
              reps_type, reps_min, reps_max, tempo, effort_type, effort_value, rest_seconds, intensifier, intensifier_on, film_set, notes)
            values (new_w, me, ex_id, xpos, xpos > 0 and coalesce((x->>'linked_to_previous')::boolean, false),
              coalesce((x->>'warmup_sets')::int, 0), coalesce((x->>'work_sets')::int, 3), coalesce(x->>'reps_type', 'range'),
              (x->>'reps_min')::int, (x->>'reps_max')::int, x->>'tempo', coalesce(x->>'effort_type', 'RIR'), x->>'effort_value',
              coalesce((x->>'rest_seconds')::int, 90), nullif(x->'intensifier', 'null'::jsonb), coalesce(x->>'intensifier_on', 'last'),
              (x->>'film_set')::int, x->>'notes');
          xpos := xpos + 1;
        end loop;
        pos := pos + 1;
      end loop;
      got_training := t.name;
  elsif training_why is null then
    training_why := 'no_match';
  end if;

  -- ----- nutrition: everyone, unless something means Adam should set it -----
  diet := coalesce(i.dietary_needs, '') || ' ' || coalesce(i.screening_details, '');
  if exists (select 1 from public.nutrition_plans where client_id = me and is_live) then
    nutrition_why := 'has_one';
  elsif i.date_of_birth is null or i.height_cm is null or i.start_weight_kg is null or i.sex is null then
    nutrition_why := 'no_stats';
  elsif not coach_ok and diet ~* '(pregnan|breastfeed|eating disorder|anorexi|bulimi|binge|diabet|coeliac|celiac|kidney|crohn|colitis|ibs|medical|medication|allerg)' then
    nutrition_why := 'food_note';
  else
    yrs := extract(year from age(i.date_of_birth));
    -- Mifflin-St Jeor, then an activity factor from training days a week.
    tdee := (10 * i.start_weight_kg + 6.25 * i.height_cm - 5 * yrs + case when i.sex = 'male' then 5 else -161 end)
      * case when coalesce(i.days_per_week, 3) <= 2 then 1.375 when i.days_per_week = 3 then 1.45 when i.days_per_week = 4 then 1.5
             when i.days_per_week = 5 then 1.55 else 1.65 end;
    -- Gentle changes only: never more than about 15% (and 500 kcal) under, 10% over.
    want := case
      when i.goal = 'fat_loss' then greatest(tdee * 0.85, tdee - 500)
      when i.goal = 'competition' then greatest(tdee * 0.9, tdee - 500)
      when i.goal = 'muscle' then tdee * 1.1
      else tdee end;
    band := least(4000, greatest(1400, (round(want / 200) * 200)::int));
    style := case
      when coalesce(i.dietary_needs, '') ~* '(vegan|plant.based)' then 'Vegan'
      when coalesce(i.dietary_needs, '') ~* '(vegetarian|veggie|no meat|pescatarian)' then 'Vegetarian'
      when i.goal in ('muscle', 'competition') or i.competes then 'High protein'
      else 'Balanced' end;
    select * into t from public.templates where kind = 'nutrition' and name = style || ', ' || to_char(band, 'FM9,999') || ' kcal';
    if found then
      insert into public.nutrition_plans (client_id, style, notes, is_live, template_name)
        values (me, coalesce(t.body->>'style', 'plan'), t.body->>'notes', true, t.name) returning id into new_plan;
      pos := 0;
      for dt in select * from jsonb_array_elements(coalesce(t.body->'day_types', '[]'::jsonb)) loop
        wd := coalesce((select array_agg(v::int) from jsonb_array_elements_text(coalesce(dt->'weekdays', '[]'::jsonb)) v), '{}');
        -- Match training and rest days to the days their programme is on.
        if cardinality(train_days) > 0 then
          if dt->>'name' = 'Training day' then
            wd := (select array_agg(distinct d order by d) from unnest(train_days) d);
          elsif dt->>'name' = 'Rest day' then
            wd := (select coalesce(array_agg(d order by d), '{}') from generate_series(1, 7) d where d <> all (train_days));
          end if;
        end if;
        insert into public.day_types (plan_id, client_id, name, position, weekdays, kcal, protein_g, carbs_g, fat_g, fibre_g,
            palms, fists, cupped, thumbs, notes)
          values (new_plan, me, coalesce(dt->>'name', 'Day ' || (pos + 1)), pos, wd,
            (dt->>'kcal')::int, (dt->>'protein_g')::int, (dt->>'carbs_g')::int, (dt->>'fat_g')::int, (dt->>'fibre_g')::int,
            (dt->>'palms')::numeric, (dt->>'fists')::numeric, (dt->>'cupped')::numeric, (dt->>'thumbs')::numeric, dt->>'notes')
          returning id into new_dt;  -- sodium and water stay empty: coach-set only
        xpos := 0;
        for m in select * from jsonb_array_elements(coalesce(dt->'meals', '[]'::jsonb)) loop
          insert into public.plan_meals (day_type_id, client_id, name, position, notes)
            values (new_dt, me, coalesce(m->>'name', 'Meal ' || (xpos + 1)), xpos, m->>'notes') returning id into new_m;
          for it in select * from jsonb_array_elements(coalesce(m->'items', '[]'::jsonb)) loop
            select id into food from public.foods where owner_id is null and lower(name) = lower(it->>'food')
              order by (brand is null) desc, created_at limit 1;
            continue when food is null or coalesce((it->>'grams')::numeric, 0) <= 0;
            insert into public.plan_meal_items (meal_id, client_id, food_id, grams, position)
              values (new_m, me, food, least(5000, (it->>'grams')::numeric), (select count(*) from public.plan_meal_items where meal_id = new_m));
          end loop;
          xpos := xpos + 1;
        end loop;
        pos := pos + 1;
      end loop;
      got_nutrition := t.name;
    else
      nutrition_why := 'no_match';
    end if;
  end if;

  -- Kept on their sign-up answers, so the Trials page can say what was given, or why not.
  result := jsonb_build_object('training', got_training, 'nutrition', got_nutrition,
    'training_why', training_why, 'nutrition_why', nutrition_why, 'at', now());
  update public.client_intake set auto_assign = result where client_id = me;
  return result;
end;
$$;

revoke all on function public.assign_trial(uuid, boolean) from public, anon, authenticated;

-- ---------- start a trial (as 0020, but a failure is now noted for Adam, not lost) ----------
create or replace function public.start_trial() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  running int;
  given jsonb;
  p record;
  w record;
  new_prog uuid;
  new_w uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.profiles where id = me and role = 'client' and status = 'signing_up') then
    raise exception 'A trial can only start at sign-up';
  end if;
  if not exists (select 1 from public.client_intake where client_id = me) then
    raise exception 'Finish the sign-up questions first';
  end if;

  select count(*) into running from public.profiles where status::text = 'trial' and trial_ends_at > now();
  perform set_config('impact.trial_start', 'on', true);
  if running >= 8 then
    update public.profiles set status = 'pending' where id = me;
    perform set_config('impact.trial_start', '', true);
    return 'full';
  end if;

  update public.profiles
    set status = 'trial', trial_started_at = now(), trial_ends_at = now() + interval '14 days'
    where id = me;
  perform set_config('impact.trial_start', '', true);

  -- The class programme and nutrition plan. If this fails for any reason, the trial still starts
  -- and Adam's starter workouts are used instead.
  begin
    given := public.assign_trial(me);
  exception when others then
    given := jsonb_build_object('error', sqlerrm, 'at', now());
    update public.client_intake set auto_assign = given where client_id = me;
  end;

  -- Otherwise copy Adam's starter workouts into the client's own live programme, so the tracker works as normal
  -- and everything they log carries over if they join.
  if given->>'training' is null then
    for p in select * from public.programmes where is_starter order by created_at limit 1 loop
      insert into public.programmes (client_id, name, notes, is_live)
        values (me, p.name, p.notes, true) returning id into new_prog;
      for w in select * from public.workouts where programme_id = p.id order by position loop
        insert into public.workouts (programme_id, client_id, name, position, notes, weekdays)
          values (new_prog, me, w.name, w.position, w.notes, w.weekdays) returning id into new_w;
        insert into public.workout_exercises (workout_id, client_id, exercise_id, position, linked_to_previous, warmup_sets, work_sets,
            reps_type, reps_min, reps_max, tempo, effort_type, effort_value, rest_seconds, intensifier, intensifier_on, film_set, notes, swap_exercise_id)
          select new_w, me, exercise_id, position, linked_to_previous, warmup_sets, work_sets,
            reps_type, reps_min, reps_max, tempo, effort_type, effort_value, rest_seconds, intensifier, intensifier_on, film_set, notes, swap_exercise_id
          from public.workout_exercises where workout_id = w.id;
      end loop;
    end loop;
  end if;
  return 'started';
end;
$$;

revoke all on function public.start_trial() from public, anon;
grant execute on function public.start_trial() to authenticated;

-- ---------- Adam's "Give plans now" button on the Trials page ----------
-- Gives the programme and nutrition plan that are missing. Adam pressing it is his OK, so a health answer
-- or a food note no longer holds it back. Missing height or weight still means no nutrition plan.
create or replace function public.coach_assign_trial(client uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coach() then raise exception 'Only the coach can do this'; end if;
  if not exists (select 1 from public.profiles where id = client and role = 'client') then raise exception 'No such client'; end if;
  return public.assign_trial(client, true);
end;
$$;

revoke all on function public.coach_assign_trial(uuid) from public, anon;
grant execute on function public.coach_assign_trial(uuid) to authenticated;
