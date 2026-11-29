-- 0027: one main goal plus up to two areas to work on most (Adam, 29 Nov 2026).
-- New goal "leaner" (Get leaner): the Build muscle programme with a gentle 10% calorie cut (at most 300 kcal).
-- Non-competitors' picked areas get one extra set on each of their exercises (never more than 5 sets).
-- Arms also adds the Arm blaster, an extra arm session on any day (two new Library templates, gym and home).
-- Needs 0026. Safe to run more than once. Run the whole file in one go.

alter table public.client_intake add column if not exists focus_areas text[] not null default '{}';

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
  ex_muscle text;
  boost text[] := '{}';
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
    -- The areas they want to work on most get one extra set on each of their exercises (up to 5 sets).
    boost := array(select mus from unnest(coalesce(i.focus_areas, '{}')) area, unnest(case area
        when 'shoulders' then array['Shoulders'] when 'chest' then array['Chest'] when 'back' then array['Back']
        when 'arms' then array['Arms'] when 'abs' then array['Core'] when 'glutes' then array['Glutes']
        when 'legs' then array['Quads', 'Hamstrings'] when 'calves' then array['Calves']
        else '{}'::text[] end) mus);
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
          select id, muscle into ex_id, ex_muscle from public.exercises where lower(name) = lower(x->>'exercise') limit 1;
          continue when ex_id is null;
          insert into public.workout_exercises (workout_id, client_id, exercise_id, position, linked_to_previous, warmup_sets, work_sets,
              reps_type, reps_min, reps_max, tempo, effort_type, effort_value, rest_seconds, intensifier, intensifier_on, film_set, notes)
            values (new_w, me, ex_id, xpos, xpos > 0 and coalesce((x->>'linked_to_previous')::boolean, false),
              coalesce((x->>'warmup_sets')::int, 0),
              coalesce((x->>'work_sets')::int, 3) + case when ex_muscle = any(boost) and coalesce((x->>'work_sets')::int, 3) < 5 then 1 else 0 end,
              coalesce(x->>'reps_type', 'range'),
              (x->>'reps_min')::int, (x->>'reps_max')::int, x->>'tempo', coalesce(x->>'effort_type', 'RIR'), x->>'effort_value',
              coalesce((x->>'rest_seconds')::int, 90), nullif(x->'intensifier', 'null'::jsonb), coalesce(x->>'intensifier_on', 'last'),
              (x->>'film_set')::int, x->>'notes');
          xpos := xpos + 1;
        end loop;
        pos := pos + 1;
      end loop;
      -- Arms as an area adds the Arm blaster: one extra arm session, on any day (gym or home version).
      if 'Arms' = any(boost) then
        dt := null;
        select body into dt from public.templates where kind = 'training'
          and name = case when nc like '%, home' then 'Arm blaster, home' else 'Arm blaster' end limit 1;
        w := dt->'workouts'->0;
        if w is not null then
          insert into public.workouts (programme_id, client_id, name, position, weekdays)
            values (new_prog, me, 'Arm blaster (extra, any day)', pos, '{}') returning id into new_w;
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
        end if;
      end if;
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
      when i.goal = 'leaner' then greatest(tdee * 0.9, tdee - 300)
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
    'training_why', training_why, 'nutrition_why', nutrition_why, 'areas', to_jsonb(i.focus_areas), 'at', now());
  update public.client_intake set auto_assign = result where client_id = me;
  return result;
end;
$$;

revoke all on function public.assign_trial(uuid, boolean) from public, anon, authenticated;

-- Arm blaster: an extra arm session (gym and home). Given to anyone who picks Arms, and in Library for anyone else.
delete from public.templates where kind = 'training' and name in ('Arm blaster', 'Arm blaster, home');
insert into public.templates (kind, name, summary, goal, level, location, audience, competitor, tags, body) values
('training', 'Arm blaster', 'One extra session for biceps and triceps, on any day. Supersets and drop sets.', 'Arms', 'Intermediate', 'Gym', 'any', 'any', '{arms,add-on}',
$${"notes": "An extra session just for arms, on any day that suits you. Biceps and triceps take turns so one rests while the other works. Add a rep each week until you reach the top of the range, then add a little weight.", "workouts": [{"name": "Arm blaster", "weekdays": [], "exercises": [{"exercise": "EZ-bar curl", "linked_to_previous": false, "warmup_sets": 1, "work_sets": 3, "reps_type": "range", "reps_min": 8, "reps_max": 10, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 90, "intensifier_on": "last", "notes": "Elbows stay by your sides, no swinging"}, {"exercise": "Close-grip bench press", "linked_to_previous": false, "warmup_sets": 1, "work_sets": 3, "reps_type": "range", "reps_min": 8, "reps_max": 10, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 120, "intensifier_on": "last", "notes": "Hands just inside shoulder width, elbows tucked"}, {"exercise": "Incline dumbbell curl", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 3, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 0, "intensifier_on": "last", "notes": "Arms hang straight down, full stretch at the bottom"}, {"exercise": "Overhead cable extension", "linked_to_previous": true, "warmup_sets": 0, "work_sets": 3, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 75, "intensifier_on": "last", "notes": "Big stretch behind the head"}, {"exercise": "Bayesian cable curl", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 2, "reps_type": "range", "reps_min": 12, "reps_max": 15, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 60, "intensifier_on": "last", "intensifier": {"type": "drop", "drops": 2, "pct": 20}}, {"exercise": "Rope pushdown", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 2, "reps_type": "range", "reps_min": 12, "reps_max": 15, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 60, "intensifier_on": "last", "intensifier": {"type": "drop", "drops": 2, "pct": 20}, "notes": "Pull the rope apart at the bottom"}, {"exercise": "Hammer curl", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 2, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "0", "rest_seconds": 60, "intensifier_on": "last", "intensifier": {"type": "rp", "mini": 2, "rest": 15}}]}]}$$::jsonb),
('training', 'Arm blaster, home', 'One extra session for biceps and triceps with dumbbells, on any day.', 'Arms', 'Beginner', 'Home', 'any', 'any', '{arms,add-on}',
$${"notes": "An extra session just for arms, on any day that suits you. Biceps and triceps take turns so one rests while the other works. Add a rep each week until you reach the top of the range, then add a little weight.", "workouts": [{"name": "Arm blaster", "weekdays": [], "exercises": [{"exercise": "Dumbbell curl", "linked_to_previous": false, "warmup_sets": 1, "work_sets": 3, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 75, "intensifier_on": "last", "notes": "Elbows stay by your sides, no swinging"}, {"exercise": "Dumbbell skull crusher", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 3, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 90, "intensifier_on": "last", "notes": "Lower to just behind your head, elbows pointing up"}, {"exercise": "Incline dumbbell curl", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 3, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 0, "intensifier_on": "last", "notes": "Arms hang straight down, full stretch at the bottom"}, {"exercise": "Overhead dumbbell extension", "linked_to_previous": true, "warmup_sets": 0, "work_sets": 3, "reps_type": "range", "reps_min": 10, "reps_max": 12, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 75, "intensifier_on": "last", "notes": "Big stretch behind the head"}, {"exercise": "Hammer curl", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 2, "reps_type": "range", "reps_min": 12, "reps_max": 15, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 60, "intensifier_on": "last", "intensifier": {"type": "drop", "drops": 2, "pct": 20}}, {"exercise": "Dumbbell kickback", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 2, "reps_type": "range", "reps_min": 12, "reps_max": 15, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "1", "rest_seconds": 60, "intensifier_on": "last", "intensifier": {"type": "drop", "drops": 2, "pct": 20}, "notes": "Upper arm stays still, squeeze at the top"}, {"exercise": "Diamond push-up", "linked_to_previous": false, "warmup_sets": 0, "work_sets": 2, "reps_type": "range", "reps_min": 8, "reps_max": 15, "tempo": "2-0-1-1", "effort_type": "RIR", "effort_value": "0", "rest_seconds": 60, "intensifier_on": "last", "notes": "As many good reps as you can. Knees down is fine"}]}]}$$::jsonb);
