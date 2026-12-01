-- Self-guided sign-ups with a food allergy start straight away (Adam, 1 Dec 2026 NZ: his test sign-up had no health or
-- injury answers but still waited for his OK). The cause: a ticked allergy (Dairy) made auto-assign hold the nutrition
-- plan for Adam, so self-guided waited for him. Now the plan is given and the food rules (0046) swap the allergy foods
-- for safe ones. Coeliac and medical notes (pregnancy, diabetes, an eating disorder...) still wait for Adam.
-- Same as 0044's self_guided_start otherwise. Needs 0044 and 0046. Safe to run more than once.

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
  -- Ticked allergies (or "allergic to ..." in the notes) no longer hold a plan back: the food rules (0046) swap those
  -- foods for safe ones. Medical notes (pregnancy, diabetes, coeliac, an eating disorder...) still wait for Adam.
  if not exists (select 1 from public.nutrition_plans where client_id = me and is_live)
     and given->>'nutrition_why' = 'food_note'
     and (coalesce(i.dietary_needs, '') || ' ' || coalesce(i.screening_details, ''))
         !~* '(pregnan|breastfeed|eating disorder|anorexi|bulimi|binge|diabet|coeliac|celiac|kidney|crohn|colitis|ibs|medical|medication)'
     and not ('coeliac' = any(coalesce(i.allergies, '{}'))) then
    begin
      perform public.assign_trial(me, true);
    exception when others then null;
    end;
  end if;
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
