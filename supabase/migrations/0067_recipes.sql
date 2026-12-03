-- Recipe library: the coach's recipes, kept in the Vault's Recipes tab and usable as meals in plans.
--
--   * recipes: name, photo, servings, time, tags, method, and who sees it (same choices as Vault folders).
--   * recipe_items: ingredients from the food library, weighed RAW, grams for the whole recipe.
--     Macros per serving are worked out from these in the app, so they're always right.
--   * recipe_clients: the ticked clients when a recipe is shared with "Chosen clients".
--   * recipe_favourites: clients can star recipes they like.
--   * plan_meals.recipe_id / recipe_servings: a plan meal made from a recipe. The ingredients are copied
--     (scaled) into plan_meal_items as usual, so Swap, Ate this and PDFs keep working, and the coach can
--     still tweak grams for one client without changing the recipe.
--   * Photos go in the public 'recipe-photos' bucket (pictures of food, nothing personal). Only the coach uploads.
--
-- A client can read a recipe that's shared with them, or one that's a meal in their live plan.
-- Needs 0065 (Vault) for nothing; safe on its own. Safe to run more than once.
-- Run it on BOTH databases: the main app and the coach-trial copy.

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  blurb text check (blurb is null or char_length(blurb) <= 300),
  photo_path text,
  serves numeric(4,1) not null default 1 check (serves > 0 and serves <= 24),
  minutes int check (minutes is null or (minutes >= 0 and minutes <= 1440)),
  tags text[] not null default '{}',
  method text check (method is null or char_length(method) <= 6000),
  share text not null default 'nobody' check (share in ('nobody', 'everyone', 'coached', 'chosen')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recipe_items (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  food_id uuid not null references public.foods (id),
  grams numeric(7,1) not null check (grams > 0 and grams <= 20000),
  position int not null default 0
);
create index if not exists recipe_items_recipe on public.recipe_items (recipe_id, position);

create table if not exists public.recipe_clients (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  primary key (recipe_id, client_id)
);
create index if not exists recipe_clients_client on public.recipe_clients (client_id);

create table if not exists public.recipe_favourites (
  client_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, recipe_id)
);

alter table public.plan_meals add column if not exists recipe_id uuid references public.recipes (id) on delete set null;
alter table public.plan_meals add column if not exists recipe_servings numeric(4,2) check (recipe_servings is null or (recipe_servings > 0 and recipe_servings <= 24));
create index if not exists plan_meals_recipe on public.plan_meals (recipe_id) where recipe_id is not null;

drop trigger if exists recipes_touch on public.recipes;
create trigger recipes_touch before update on public.recipes
  for each row execute function public.touch_updated_at();

-- Can the signed-in person see this recipe? Shared with them (like the Vault), or a meal in their live plan.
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
      )
  );
$$;
grant execute on function public.recipe_can_see(uuid) to authenticated;

alter table public.recipes enable row level security;
alter table public.recipe_items enable row level security;
alter table public.recipe_clients enable row level security;
alter table public.recipe_favourites enable row level security;

drop policy if exists "recipes: shared or coach reads" on public.recipes;
create policy "recipes: shared or coach reads" on public.recipes for select
  using (public.recipe_can_see(id));
drop policy if exists "recipes: coach writes" on public.recipes;
create policy "recipes: coach writes" on public.recipes for all
  using (public.is_coach()) with check (public.is_coach());

drop policy if exists "recipe items: shared or coach reads" on public.recipe_items;
create policy "recipe items: shared or coach reads" on public.recipe_items for select
  using (public.recipe_can_see(recipe_id));
drop policy if exists "recipe items: coach writes" on public.recipe_items;
create policy "recipe items: coach writes" on public.recipe_items for all
  using (public.is_coach()) with check (public.is_coach());

drop policy if exists "recipe shares: own or coach reads" on public.recipe_clients;
create policy "recipe shares: own or coach reads" on public.recipe_clients for select
  using (client_id = auth.uid() or public.is_coach());
drop policy if exists "recipe shares: coach writes" on public.recipe_clients;
create policy "recipe shares: coach writes" on public.recipe_clients for all
  using (public.is_coach()) with check (public.is_coach());

drop policy if exists "recipe favourites: own or coach reads" on public.recipe_favourites;
create policy "recipe favourites: own or coach reads" on public.recipe_favourites for select
  using (client_id = auth.uid() or public.is_coach());
drop policy if exists "recipe favourites: own adds" on public.recipe_favourites;
create policy "recipe favourites: own adds" on public.recipe_favourites for insert
  with check (client_id = auth.uid() and public.recipe_can_see(recipe_id));
drop policy if exists "recipe favourites: own or coach removes" on public.recipe_favourites;
create policy "recipe favourites: own or coach removes" on public.recipe_favourites for delete
  using (client_id = auth.uid() or public.is_coach());

grant select, insert, update, delete on public.recipes to authenticated;
grant select, insert, update, delete on public.recipe_items to authenticated;
grant select, insert, update, delete on public.recipe_clients to authenticated;
grant select, insert, delete on public.recipe_favourites to authenticated;

-- Photos: public bucket (food photos only), up to 15 MB, images only. Only the coach can add or remove them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('recipe-photos', 'recipe-photos', true, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "recipe photos: coach uploads" on storage.objects;
create policy "recipe photos: coach uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-photos' and public.is_coach());
drop policy if exists "recipe photos: coach deletes" on storage.objects;
create policy "recipe photos: coach deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-photos' and public.is_coach());
