-- Meal options: up to 5 versions of a planned meal (e.g. 5 breakfasts), so a month-long plan has variety.
--
--   * Option 1 is the meal itself (plan_meals + plan_meal_items), so everything that reads plans keeps working.
--   * Options 2 to 5 live here, one row each, with their foods as a small list: [{ "food_id": "...", "grams": 60 }].
--     The app matches each option to option 1's protein, carbs and fat, so whichever the client picks, the day stays on target.
--   * recipe_id / recipe_servings: an option can be a recipe (SQL 0067). The link is only added if the recipes table is there.
--   * The client reads the options in their live plan. Only the coach changes them.
--
-- Run AFTER 0067 (recipes). Safe to run more than once. Run it on BOTH databases: the main app and the coach-trial copy.

create table if not exists public.meal_options (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.plan_meals (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  option_no smallint not null check (option_no between 2 and 5),
  name text not null check (char_length(name) between 1 and 60),
  notes text check (notes is null or char_length(notes) <= 500),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  recipe_id uuid,
  recipe_servings numeric(4, 2),
  created_at timestamptz not null default now(),
  unique (meal_id, option_no)
);
create index if not exists meal_options_client on public.meal_options (client_id);

do $$
begin
  if to_regclass('public.recipes') is not null and not exists (
    select 1 from pg_constraint where conname = 'meal_options_recipe_fk'
  ) then
    alter table public.meal_options
      add constraint meal_options_recipe_fk foreign key (recipe_id) references public.recipes (id) on delete set null;
  end if;
end $$;

alter table public.meal_options enable row level security;

drop policy if exists "meal options: client reads own live, coach reads all" on public.meal_options;
create policy "meal options: client reads own live, coach reads all" on public.meal_options for select
  using (public.is_coach() or (client_id = auth.uid() and exists (
    select 1 from public.plan_meals m join public.day_types d on d.id = m.day_type_id join public.nutrition_plans p on p.id = d.plan_id
    where m.id = meal_id and p.is_live)));
drop policy if exists "meal options: coach inserts" on public.meal_options;
create policy "meal options: coach inserts" on public.meal_options for insert with check (public.is_coach());
drop policy if exists "meal options: coach updates" on public.meal_options;
create policy "meal options: coach updates" on public.meal_options for update using (public.is_coach());
drop policy if exists "meal options: coach deletes" on public.meal_options;
create policy "meal options: coach deletes" on public.meal_options for delete using (public.is_coach());

-- A client can open a recipe that's an option in their live plan, as well as one that's a meal (recipe_can_see from 0067).
-- Needs 0067 run first.
create or replace function public.recipe_can_see(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_coach() or exists (
    select 1
    from public.recipes r
    join public.profiles p on p.id = auth.uid() and p.role = 'client'
    where r.id = rid
      and p.status not in ('signing_up', 'ended')
      and (
        r.share = 'everyone'
        or (r.share = 'coached' and p.status in ('active', 'paused'))
        or (r.share = 'chosen' and exists (select 1 from public.recipe_clients c where c.recipe_id = r.id and c.client_id = p.id))
        or exists (
          select 1 from public.plan_meals m
          join public.day_types d on d.id = m.day_type_id
          join public.nutrition_plans n on n.id = d.plan_id
          where m.recipe_id = r.id and m.client_id = p.id and n.is_live
        )
        or exists (
          select 1 from public.meal_options o
          join public.plan_meals m on m.id = o.meal_id
          join public.day_types d on d.id = m.day_type_id
          join public.nutrition_plans n on n.id = d.plan_id
          where o.recipe_id = r.id and o.client_id = p.id and n.is_live
        )
      )
  );
$$;
grant execute on function public.recipe_can_see(uuid) to authenticated;
