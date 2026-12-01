-- Health and injury answers for self-guided sign-ups (Adam, 1 Dec 2026 NZ).
--   * The serious health questions (heart, chest pain, dizziness, pregnancy or a recent birth, eating disorder) wait for
--     Adam's OK instead of going to him as a coaching application. Nothing is charged while they wait. Adam taps
--     "Approve self-guided" (or "Offer coaching instead") on the Self-guided page.
--   * A joint problem, another long-term condition or medication: they tick "I'm fit to train" and start straight away.
--     The app now only sets client_intake.screening_flag for the serious answers; screening still holds every answer.
--   * Injury-aware swaps: client_intake.injury_areas (knees, lower_back, shoulders, hips, wrists). Exercises that load
--     a sore area are swapped for kinder ones in auto-given programmes (self-guided and trials only), with a note.
-- Needs 0039, 0042 and 0043. Safe to run more than once.

alter table public.client_intake add column if not exists injury_areas text[] not null default '{}';
alter table public.client_intake add column if not exists fit_to_train_at timestamptz;

-- ---------- waiting for Adam's OK ----------
create table if not exists public.sg_holds (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('health', 'needs_adam')),
  created_at timestamptz not null default now()
);
alter table public.sg_holds enable row level security;
drop policy if exists "sg holds: client reads own, coach reads all" on public.sg_holds;
create policy "sg holds: client reads own, coach reads all" on public.sg_holds for select
  using (client_id = auth.uid() or public.is_coach());
drop policy if exists "sg holds: coach deletes" on public.sg_holds;
create policy "sg holds: coach deletes" on public.sg_holds for delete using (public.is_coach());
grant select, delete on public.sg_holds to authenticated;

-- Same as 0039's start_self_guided(), except:
--   * a serious health answer, or plans auto-assign couldn't give, wait for Adam (a row in sg_holds) instead of
--     becoming a coaching application;
--   * coach_ok (Adam's "Approve self-guided") skips those checks and the show-date check, and clears the hold.
-- Returns 'started', 'health', 'competitor' or 'needs_adam' as before.
create or replace function public.self_guided_start(me uuid, coach_ok boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  st text;
  i record;
  given jsonb;
  g text;
  yrs numeric;
  bmr numeric;
  tdee numeric;
  kcal int;
  steps int;
  cardio int;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select status::text into st from public.profiles where id = me and role = 'client';
  if st is null or not (st in ('signing_up', 'trial')
                        or (coach_ok and st = 'pending' and exists (select 1 from public.sg_holds where client_id = me))) then
    raise exception 'Self-guided can only start at sign-up or from a free trial';
  end if;
  select * into i from public.client_intake where client_id = me;
  if not found then raise exception 'Finish the sign-up questions first'; end if;

  perform set_config('impact.trial_start', 'on', true);
  if not coach_ok then
    if i.screening_flag then
      insert into public.sg_holds (client_id, reason) values (me, 'health')
        on conflict (client_id) do update set reason = excluded.reason, created_at = now();
      if st = 'signing_up' then update public.profiles set status = 'pending' where id = me; end if;
      perform set_config('impact.trial_start', '', true);
      return 'health';
    end if;
    if i.goal = 'competition' or (i.competes and i.goal_date is not null and i.goal_date < current_date + 140) then
      if st = 'signing_up' then update public.profiles set status = 'pending' where id = me; end if;
      perform set_config('impact.trial_start', '', true);
      return 'competitor';
    end if;
  end if;

  update public.profiles set status = 'self_guided' where id = me;
  perform set_config('impact.trial_start', '', true);

  -- The same templates trials get. A trial keeps the plans it already has.
  begin
    given := public.assign_trial(me, coach_ok);
  exception when others then
    given := jsonb_build_object('held', true, 'error', sqlerrm);
  end;
  if not exists (select 1 from public.programmes where client_id = me and is_live)
     or not exists (select 1 from public.nutrition_plans where client_id = me and is_live) then
    perform set_config('impact.trial_start', 'on', true);
    update public.profiles set status = case when st = 'trial' then 'trial'::public.client_status else 'pending'::public.client_status end where id = me;
    perform set_config('impact.trial_start', '', true);
    insert into public.sg_holds (client_id, reason) values (me, 'needs_adam')
      on conflict (client_id) do update set reason = excluded.reason;
    return 'needs_adam';
  end if;
  delete from public.sg_holds where client_id = me;

  g := case when i.goal in ('fat_loss', 'leaner') then 'fat_loss' when i.goal in ('muscle', 'performance') then 'muscle' else 'maintain' end;
  steps := case g when 'muscle' then 7000 else 8000 end;
  cardio := case g when 'fat_loss' then 60 when 'muscle' then 30 else 90 end;

  insert into public.cardio_plans (client_id, weekly_minutes, daily_steps)
    values (me, cardio, steps)
    on conflict (client_id) do nothing;
  select coalesce(daily_steps, steps), weekly_minutes into steps, cardio from public.cardio_plans where client_id = me;

  insert into public.client_settings (client_id, checkin_module, measurements)
    values (me, case g when 'fat_loss' then 'fat_loss' when 'muscle' then 'off_season' else 'general' end, g <> 'fat_loss')
    on conflict (client_id) do update set measurements = excluded.measurements or public.client_settings.measurements;

  select round(sum(dt.kcal * greatest(1, cardinality(dt.weekdays)))::numeric / nullif(sum(greatest(1, cardinality(dt.weekdays))), 0))::int
    into kcal
    from public.day_types dt join public.nutrition_plans p on p.id = dt.plan_id
    where p.client_id = me and p.is_live and dt.kcal is not null and (dt.week is null or dt.week = 1);

  if i.date_of_birth is not null and i.height_cm is not null and i.start_weight_kg is not null then
    yrs := extract(year from age(i.date_of_birth));
    bmr := 10 * i.start_weight_kg + 6.25 * i.height_cm - 5 * yrs + case when i.sex = 'male' then 5 else -161 end;
    tdee := bmr * case when coalesce(i.days_per_week, 3) <= 2 then 1.375 when i.days_per_week = 3 then 1.45 when i.days_per_week = 4 then 1.5
                       when i.days_per_week = 5 then 1.55 else 1.65 end;
  end if;

  insert into public.sg_plans (client_id, goal, start_kcal, start_steps, start_cardio, bmr, maintenance_kcal)
    values (me, g, kcal, coalesce(steps, 8000), coalesce(cardio, 0), round(bmr)::int, (round(tdee / 25) * 25)::int)
    on conflict (client_id) do update set goal = excluded.goal, start_kcal = excluded.start_kcal, start_steps = excluded.start_steps,
      start_cardio = excluded.start_cardio, bmr = excluded.bmr, maintenance_kcal = excluded.maintenance_kcal,
      started_at = now(), block_started_at = now(), next_cut = 0, cuts_in_row = 0, break_until = null, break_return_kcal = null;

  insert into public.subscriptions (client_id) values (me) on conflict (client_id) do nothing;
  return 'started';
end;
$$;
revoke all on function public.self_guided_start(uuid, boolean) from public, anon, authenticated;

create or replace function public.start_self_guided() returns text
language sql security definer set search_path = public as $$ select public.self_guided_start(auth.uid(), false); $$;
revoke all on function public.start_self_guided() from public, anon;
grant execute on function public.start_self_guided() to authenticated;

-- Adam's "Approve self-guided".
create or replace function public.coach_start_self_guided(client uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coach() then raise exception 'Only Adam can do this'; end if;
  return public.self_guided_start(client, true);
end $$;
revoke all on function public.coach_start_self_guided(uuid) from public, anon;
grant execute on function public.coach_start_self_guided(uuid) to authenticated;

-- ---------- injury-aware swaps ----------
-- Each rule: the sore area, the exercises that load it, and kinder swaps in order of preference. The first swap that
-- their kit allows, that isn't already in the workout and doesn't load another sore area is used. No swap: it's dropped.
create or replace function public.injury_rules() returns table (area text, avoid text[], swaps text[])
language sql immutable as $$ values
  ('knees', array['bulgarian split squat', 'walking lunge', 'deficit reverse lunge', 'reverse lunge', 'smith machine front-foot-elevated split squat',
     'glute-focused step-up', 'step-up', 'cyclist squat', 'heel-elevated dumbbell squat', 'heel-elevated goblet squat', 'pendulum squat', 'hack squat',
     'reverse hack squat', 'barbell back squat', 'goblet squat', 'thruster', 'burpee', 'sled push', 'leg extension', 'single-leg leg extension', 'sissy squat'],
   array['Leg press', 'Box squat', 'Barbell hip thrust', 'Machine hip thrust', 'Dumbbell hip thrust', 'Glute bridge']),
  ('lower_back', array['conventional deadlift', 'romanian deadlift', 'stiff-leg deadlift', 'dumbbell romanian deadlift', 'single-leg romanian deadlift',
     'kettlebell swing', '45° back extension', 'glute-focused back extension', 'cable pull-through', 'good morning'],
   array['Lying leg curl', 'Seated leg curl', 'Machine hip thrust', 'Dumbbell leg curl', 'Dumbbell hip thrust', 'Glute bridge']),
  ('lower_back', array['barbell row', 'kroc row', 'pendlay row', 't-bar row'],
   array['Chest-supported T-bar row', 'Seated cable row', 'Chest-supported dumbbell row', 'Seal row']),
  ('lower_back', array['bent-over rear delt raise'], array['Reverse pec deck', 'Chest-supported rear delt raise']),
  ('lower_back', array['barbell back squat', 'thruster'], array['Leg press', 'Hack squat', 'Goblet squat']),
  ('lower_back', array['standing barbell overhead press'], array['Machine shoulder press', 'Seated dumbbell shoulder press']),
  ('lower_back', array['farmer''s walk', 'burpee', 'barbell shrug'], '{}'::text[]),
  ('shoulders', array['standing barbell overhead press', 'seated dumbbell shoulder press', 'machine shoulder press', 'arnold press', 'thruster'],
   array['Landmine press', 'Cable lateral raise', 'Lateral raise']),
  ('shoulders', array['upright row (cable)', 'dumbbell upright row', 'barbell upright row'],
   array['Cable lateral raise', 'Machine lateral raise', 'Lateral raise', 'Seated lateral raise']),
  ('shoulders', array['chest dip', 'dips', 'bench dip', 'assisted dip'], array['Machine chest press', 'Rope pushdown', 'Dumbbell bench press', 'Dumbbell kickback']),
  ('shoulders', array['barbell bench press', 'incline barbell bench press', 'smith machine incline press'],
   array['Machine chest press', 'Incline machine press', 'Dumbbell bench press', 'Incline dumbbell press']),
  ('shoulders', array['close-grip bench press'], array['Rope pushdown', 'Dumbbell kickback']),
  ('shoulders', array['dumbbell pullover', 'dumbbell pullover (lats)'], array['Straight-arm cable pulldown', 'Close-grip lat pulldown', 'Chest-supported dumbbell row']),
  ('shoulders', array['burpee'], '{}'::text[]),
  ('hips', array['bulgarian split squat', 'walking lunge', 'deficit reverse lunge', 'reverse lunge', 'smith machine front-foot-elevated split squat',
     'glute-focused step-up', 'step-up', 'cyclist squat'],
   array['Leg press', 'Hack squat', 'Goblet squat', 'Glute bridge']),
  ('hips', array['barbell back squat', 'conventional deadlift', 'single-leg romanian deadlift', 'kettlebell swing', 'sled push', 'burpee'],
   array['Leg press', 'Lying leg curl', 'Seated leg curl', 'Dumbbell leg curl', 'Glute bridge']),
  ('hips', array['hip adduction machine'], '{}'::text[]),
  ('wrists', array['barbell curl', 'ez-bar curl', 'preacher curl', 'spider curl'], array['Hammer curl', 'Cable curl']),
  ('wrists', array['skull crusher', 'dumbbell skull crusher', 'close-grip bench press', 'overhead cable extension', 'overhead dumbbell extension',
     'dips', 'chest dip', 'bench dip', 'assisted dip'],
   array['Rope pushdown', 'Cable kickback (triceps)', 'Dumbbell kickback']),
  ('wrists', array['barbell bench press', 'incline barbell bench press'], array['Machine chest press', 'Incline machine press', 'Dumbbell bench press']),
  ('wrists', array['farmer''s walk'], '{}'::text[])
$$;

create or replace function public.swap_for_injuries(wid uuid, areas text[], kit text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  bad text[];
  r record;
  pick record;
  label text;
begin
  if coalesce(cardinality(areas), 0) = 0 then return; end if;
  select coalesce(array_agg(distinct a), '{}') into bad from public.injury_rules() x, unnest(x.avoid) a where x.area = any(areas);

  for r in select we.id, we.position, we.linked_to_previous, lower(e.name) as n
           from workout_exercises we join exercises e on e.id = we.exercise_id
           where we.workout_id = wid and lower(e.name) = any(bad) order by we.position loop
    select x.area into label from public.injury_rules() x where x.area = any(areas) and r.n = any(x.avoid) limit 1;
    -- The first kinder swap that fits: their kit (no gym on file means anything goes), not already in the workout,
    -- and not loading another sore area.
    select e.id, e.name into pick
      from public.injury_rules() x, unnest(x.swaps) with ordinality s(name, ord)
      join exercises e on lower(e.name) = lower(s.name)
      where x.area = any(areas) and r.n = any(x.avoid)
        and lower(e.name) <> all(bad)
        and (kit is null or coalesce(e.equipment, '{}') <@ kit)
        and not exists (select 1 from workout_exercises o where o.workout_id = wid and o.exercise_id = e.id)
      order by s.ord limit 1;
    if pick.id is not null then
      update workout_exercises set exercise_id = pick.id, swap_exercise_id = null,
          notes = 'Swapped in for your ' || case label when 'lower_back' then 'lower back' when 'wrists' then 'wrists and elbows' else label end
                  || '. Keep it pain-free, and stop if anything hurts.'
        where id = r.id;
    else
      -- Keep a superset whole: if the next exercise was linked to this one, it stands on its own now.
      if not r.linked_to_previous then
        update workout_exercises set linked_to_previous = false
          where id = (select id from workout_exercises where workout_id = wid and position > r.position order by position limit 1);
      end if;
      delete from workout_exercises where id = r.id;
    end if;
    pick := null;
  end loop;

  -- The "swap if busy" exercise shouldn't load a sore area either.
  update workout_exercises we set swap_exercise_id = null
    from exercises e where e.id = we.swap_exercise_id and we.workout_id = wid and lower(e.name) = any(bad);
end $$;
revoke all on function public.swap_for_injuries(uuid, text[], text[]) from public, anon, authenticated;

-- 0043's trim, now with the injury swaps first. The app already calls this after every auto-given plan.
create or replace function public.trim_given_programme(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  w record;
  keep text[];
  sore text[];
  kit text[];
begin
  if not exists (select 1 from profiles where id = cid and status::text in ('self_guided', 'trial')) then return; end if;
  select array(select mus from unnest(coalesce(i.focus_areas, '{}')) area, unnest(case area
      when 'shoulders' then array['Shoulders'] when 'chest' then array['Chest'] when 'back' then array['Back']
      when 'arms' then array['Arms'] when 'abs' then array['Core'] when 'glutes' then array['Glutes']
      when 'legs' then array['Quads', 'Hamstrings'] when 'calves' then array['Calves']
      else '{}'::text[] end) mus), coalesce(i.injury_areas, '{}')
    into keep, sore from client_intake i where i.client_id = cid;
  select g.equipment into kit from gyms g where g.client_id = cid order by g.is_main desc, g.created_at limit 1;
  for w in select wk.id from workouts wk join programmes p on p.id = wk.programme_id
           where p.client_id = cid and p.is_live and p.template_name is not null and not coalesce(p.client_made, false) loop
    perform public.swap_for_injuries(w.id, coalesce(sore, '{}'), kit);
    perform public.trim_workout_sets(w.id, coalesce(keep, '{}'), 15);
  end loop;
end $$;
revoke all on function public.trim_given_programme(uuid) from public, anon, authenticated;

-- Clients already signed up: pick up sore areas from what they wrote in "Any injuries", then swap.
update public.client_intake set injury_areas = array(select a from unnest(array[
    case when injuries ~* 'knee' then 'knees' end,
    case when injuries ~* '(lower back|back pain|bad back|spine|disc|sciatica|lumbar)' then 'lower_back' end,
    case when injuries ~* '(shoulder|rotator)' then 'shoulders' end,
    case when injuries ~* '\mhips?\M' then 'hips' end,
    case when injuries ~* '(wrist|elbow)' then 'wrists' end]) a where a is not null)
  where cardinality(injury_areas) = 0 and coalesce(injuries, '') <> '';

do $$
declare c record;
begin
  for c in select id from profiles where status::text in ('self_guided', 'trial') loop
    perform public.trim_given_programme(c.id);
  end loop;
end $$;
