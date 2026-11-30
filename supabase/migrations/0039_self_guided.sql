-- 0039: the self-guided tier (Adam, 30 Nov 2026).
--   * A new "self_guided" client status. Self-guided clients get Adam's template programme and nutrition plan
--     automatically (the same auto-assign as trials), pay £29 a month by card through Stripe, and get no
--     one-to-one time from Adam.
--   * subscriptions: their Stripe subscription, written only by the Stripe webhook (server side).
--   * sg_plans: where each self-guided client started (calories, steps, cardio), for the limits in the rules.
--   * sg_reviews: every fortnightly review the calorie, steps and cardio rules made, and why.
--   * can_add(): self-guided clients can only add new things while their subscription is paid up
--     (or within 7 days of a failed payment).
--   * start_self_guided(): the only way into self-guided, at the end of sign-up or from a free trial.
-- Needs 0013 and 0030. Safe to run more than once. Run the whole file in one go.

alter type public.client_status add value if not exists 'self_guided';

-- A record of the self-guided terms tick (start now, and the 14-day cancellation right).
alter table public.consents drop constraint if exists consents_kind_check;
alter table public.consents add constraint consents_kind_check
  check (kind in ('privacy_policy', 'health_data', 'progress_photos', 'marketing_photos', 'cycle_data', 'marketing_contact', 'self_guided_terms'));

-- ---------- Stripe subscriptions ----------
create table if not exists public.subscriptions (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  status text not null default 'none'
    check (status in ('none', 'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'unpaid', 'canceled', 'paused')),
  trial_end timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  past_due_since timestamptz,
  trial_used boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_customer on public.subscriptions (stripe_customer_id);
drop trigger if exists subscriptions_touch on public.subscriptions;
create trigger subscriptions_touch before update on public.subscriptions for each row execute function public.touch_updated_at();

alter table public.subscriptions enable row level security;
drop policy if exists "subscriptions: read own or coach" on public.subscriptions;
create policy "subscriptions: read own or coach" on public.subscriptions for select using (client_id = auth.uid() or public.is_coach());
-- No insert, update or delete policies: only the Stripe webhook (with the server-only service key) writes here.

-- ---------- where each self-guided client started ----------
create table if not exists public.sg_plans (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  goal text not null check (goal in ('fat_loss', 'muscle', 'maintain')),
  started_at timestamptz not null default now(),
  start_kcal int,
  start_steps int not null default 8000,
  start_cardio int not null default 60,      -- minutes a week
  bmr int,                                   -- estimated resting burn (Mifflin-St Jeor)
  maintenance_kcal int,                      -- estimated maintenance, for diet breaks and warning signs
  next_cut int not null default 0,           -- which lever a cut uses next: 0 steps, 1 calories, 2 cardio
  cuts_in_row int not null default 0,
  block_started_at timestamptz not null default now(), -- start of this stretch of fat loss (reset by a break)
  break_until date,                          -- on a maintenance fortnight until this date
  break_return_kcal int,                     -- calories to go back to after the break
  updated_at timestamptz not null default now()
);
drop trigger if exists sg_plans_touch on public.sg_plans;
create trigger sg_plans_touch before update on public.sg_plans for each row execute function public.touch_updated_at();
alter table public.sg_plans enable row level security;
drop policy if exists "sg plans: read own or coach" on public.sg_plans;
create policy "sg plans: read own or coach" on public.sg_plans for select using (client_id = auth.uid() or public.is_coach());

-- ---------- each fortnightly review ----------
create table if not exists public.sg_reviews (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  checkin_id uuid references public.checkins (id) on delete set null,
  created_at timestamptz not null default now(),
  outcome text not null,                     -- 'change', 'no_change', 'hold' or 'break'
  rule text,                                 -- which rule or safety check decided it
  lever text,                                -- 'steps', 'kcal', 'cardio' or null
  before jsonb not null default '{}'::jsonb, -- { kcal, steps, cardio }
  after jsonb not null default '{}'::jsonb,
  inputs jsonb not null default '{}'::jsonb, -- what the rules read
  message text not null,
  flag text,                                 -- shown on Adam's Self-guided list; he isn't expected to reply
  offer_break boolean not null default false
);
create index if not exists sg_reviews_client on public.sg_reviews (client_id, created_at desc);
alter table public.sg_reviews enable row level security;
drop policy if exists "sg reviews: read own or coach" on public.sg_reviews;
create policy "sg reviews: read own or coach" on public.sg_reviews for select using (client_id = auth.uid() or public.is_coach());

grant select on public.subscriptions, public.sg_plans, public.sg_reviews to authenticated;

-- ---------- is this person able to add new things? ----------
-- False for a trial client whose 14 days are up, and for a self-guided client without a paid-up subscription
-- (a failed payment gets 7 days' grace). Everything stays readable.
create or replace function public.can_add() returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (
        (p.status::text = 'trial' and p.trial_ends_at is not null and p.trial_ends_at < now())
        or (p.status::text = 'self_guided' and not exists (
          select 1 from public.subscriptions s
          where s.client_id = p.id
            and (s.status in ('trialing', 'active')
                 or (s.status in ('past_due', 'unpaid') and s.past_due_since > now() - interval '7 days'))
        ))
      )
  );
$$;
grant execute on function public.can_add() to authenticated;

-- Self-guided clients log weigh-ins, steps and cardio too, so those follow the same rule.
do $$
declare t text;
begin
  foreach t in array array['weight_logs', 'step_logs', 'cardio_logs', 'habit_logs'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "trial over: read only" on public.%I', t);
      execute format('create policy "trial over: read only" on public.%I as restrictive for insert to authenticated with check (public.can_add())', t);
    end if;
  end loop;
end $$;

-- ---------- start self-guided ----------
-- Called by the client at the end of sign-up, or from a free trial. Returns:
--   'started'     on self-guided, with plans given (or kept, coming from a trial)
--   'health'      a yes to a health question: sent to Adam as a coaching application instead
--   'competitor'  competing within 20 weeks: sent to Adam (Prep coaching) instead
--   'needs_adam'  auto-assign couldn't give both plans (for example a food or medical note): sent to Adam instead
create or replace function public.start_self_guided() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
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
  if st is null or st not in ('signing_up', 'trial') then
    raise exception 'Self-guided can only start at sign-up or from a free trial';
  end if;
  select * into i from public.client_intake where client_id = me;
  if not found then raise exception 'Finish the sign-up questions first'; end if;

  perform set_config('impact.trial_start', 'on', true);
  if i.screening_flag then
    if st = 'signing_up' then update public.profiles set status = 'pending' where id = me; end if;
    perform set_config('impact.trial_start', '', true);
    return 'health';
  end if;
  if i.goal = 'competition' or (i.competes and i.goal_date is not null and i.goal_date < current_date + 140) then
    if st = 'signing_up' then update public.profiles set status = 'pending' where id = me; end if;
    perform set_config('impact.trial_start', '', true);
    return 'competitor';
  end if;

  update public.profiles set status = 'self_guided' where id = me;
  perform set_config('impact.trial_start', '', true);

  -- The same templates trials get. A trial keeps the plans it already has.
  begin
    given := public.assign_trial(me);
  exception when others then
    given := jsonb_build_object('held', true, 'error', sqlerrm);
  end;
  if not exists (select 1 from public.programmes where client_id = me and is_live)
     or not exists (select 1 from public.nutrition_plans where client_id = me and is_live) then
    perform set_config('impact.trial_start', 'on', true);
    update public.profiles set status = case when st = 'trial' then 'trial'::public.client_status else 'pending'::public.client_status end where id = me;
    perform set_config('impact.trial_start', '', true);
    return 'needs_adam';
  end if;

  g := case when i.goal in ('fat_loss', 'leaner') then 'fat_loss' when i.goal in ('muscle', 'performance') then 'muscle' else 'maintain' end;
  -- Starting steps and cardio by goal (Adam to confirm): fat loss 8,000 and 60 minutes a week,
  -- muscle 7,000 and 30, fitter and healthier 8,000 and 90.
  steps := case g when 'muscle' then 7000 else 8000 end;
  cardio := case g when 'fat_loss' then 60 when 'muscle' then 30 else 90 end;

  insert into public.cardio_plans (client_id, weekly_minutes, daily_steps)
    values (me, cardio, steps)
    on conflict (client_id) do nothing;
  select coalesce(daily_steps, steps), weekly_minutes into steps, cardio from public.cardio_plans where client_id = me;

  -- Check-ins ask for the waist each time (fat loss module, or measurements for everyone else).
  insert into public.client_settings (client_id, checkin_module, measurements)
    values (me, case g when 'fat_loss' then 'fat_loss' when 'muscle' then 'off_season' else 'general' end, g <> 'fat_loss')
    on conflict (client_id) do update set measurements = excluded.measurements or public.client_settings.measurements;

  -- Their average day across the week, weighted by how many days each day type covers.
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

revoke all on function public.start_self_guided() from public, anon;
grant execute on function public.start_self_guided() to authenticated;
