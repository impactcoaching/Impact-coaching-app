-- 0093: clients make their own recipes (Adam, 16 Dec 2026 NZ).
-- A client builds a recipe from the food library (raw grams for the whole thing, how many servings it makes),
-- sees the macros per serving, and logs it to any meal in their food diary.
--
--   * recipes.owner_id: the client who made it. Empty = the coach's own library recipe, as before.
--   * A client's recipe is private to them and their own coach. It never shows in the coach's Vault,
--     never goes to other clients, and has no photo (the photo bucket is public).
--   * The client can add, change and delete their own; their coach can read them (and tidy them if needed).
--
-- Needs 0067 (recipes) and 0078 (coach separation). Safe to run more than once. Main database only.

alter table public.recipes add column if not exists owner_id uuid references public.profiles (id) on delete cascade;
create index if not exists recipes_owner on public.recipes (owner_id) where owner_id is not null;

-- Is this recipe one I (a client) made? Used by the ingredient rules.
create or replace function public.is_my_own_recipe(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.recipes r
    join public.profiles p on p.id = auth.uid()
    where r.id = rid and r.owner_id = p.id and r.coach_id is not distinct from p.coach_id
  );
$$;
grant execute on function public.is_my_own_recipe(uuid) to authenticated;

-- Can the signed-in person see this recipe? As 0078, plus: a client always sees their own.
create or replace function public.recipe_can_see(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.owns_recipe(rid::text) or public.is_my_own_recipe(rid) or exists (
    select 1
    from public.recipes r
    join public.profiles p on p.id = auth.uid() and p.role = 'client'
    where r.id = rid
      and r.owner_id is null
      and r.coach_id = p.coach_id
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

-- A coach's recipe can only be "owned" by one of their own clients.
create or replace function public.recipes_owner_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.owner_id and p.coach_id is not distinct from new.coach_id
  ) then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;
drop trigger if exists recipes_owner_check on public.recipes;
create trigger recipes_owner_check before insert or update of owner_id, coach_id on public.recipes
  for each row execute function public.recipes_owner_check();

-- Clients: their own recipes only, kept private (no sharing, no photo), in their own coach's business.
drop policy if exists "recipes: client writes own" on public.recipes;
create policy "recipes: client writes own" on public.recipes for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and coach_id is not distinct from public.my_coach_id() and share = 'nobody' and photo_path is null);

drop policy if exists "recipe items: client writes own" on public.recipe_items;
create policy "recipe items: client writes own" on public.recipe_items for all
  using (public.is_my_own_recipe(recipe_id))
  with check (public.is_my_own_recipe(recipe_id));
