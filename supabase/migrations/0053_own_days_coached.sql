-- My own days for coaching clients too (Adam, 2 Dec 2026 NZ). Adam's plan stays the main thing; a coaching client can
-- build their own days to the targets he sets, unless he switches it off for them. Run after 0040_own_plans.sql.
-- Safe to run more than once.

-- Adam's per-client switch. On unless he turns it off. (Self-guided clients always have own days.)
alter table public.client_settings add column if not exists own_days boolean not null default true;

create or replace function public.can_own_days() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'client'
      and (
        p.status::text = 'self_guided'
        or (p.status::text in ('active', 'paused')
            and coalesce((select s.own_days from public.client_settings s where s.client_id = p.id), true))
      )
  );
$$;
revoke all on function public.can_own_days() from public, anon;
grant execute on function public.can_own_days() to authenticated;

-- Same rules as 0040, with "self-guided" widened to "allowed own days".
drop policy if exists "day types: self-guided client inserts own" on public.day_types;
drop policy if exists "day types: client inserts own" on public.day_types;
create policy "day types: client inserts own" on public.day_types for insert
  with check (client_id = auth.uid() and client_made and public.own_live_plan(plan_id) and public.can_own_days() and public.can_add());

drop policy if exists "plan meals: self-guided client inserts own" on public.plan_meals;
drop policy if exists "plan meals: client inserts own" on public.plan_meals;
create policy "plan meals: client inserts own" on public.plan_meals for insert
  with check (client_id = auth.uid() and public.own_day(day_type_id) and public.can_own_days() and public.can_add());

drop policy if exists "plan meal items: self-guided client inserts own" on public.plan_meal_items;
drop policy if exists "plan meal items: client inserts own" on public.plan_meal_items;
create policy "plan meal items: client inserts own" on public.plan_meal_items for insert
  with check (client_id = auth.uid() and public.own_meal(meal_id) and public.can_own_days() and public.can_add());
