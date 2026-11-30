-- Saved meals (30 Nov 2026): a client saves the foods in a diary meal (e.g. "Yoghurt and granola")
-- and logs them all again in one tap.
--   items: a list of {food_id, grams}, 1 to 30 of them.
--   Clients see, add, rename and delete their own; Adam (public.is_coach()) sees everyone's.
--   No new rows once a free trial has finished, like the rest of the diary.
-- Safe to run more than once.

create table if not exists public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  created_at timestamptz not null default now()
);
create index if not exists saved_meals_client_idx on public.saved_meals (client_id, created_at desc);

alter table public.saved_meals enable row level security;

drop policy if exists "saved meals: read own or coach" on public.saved_meals;
create policy "saved meals: read own or coach" on public.saved_meals for select using (client_id = auth.uid() or public.is_coach());
drop policy if exists "saved meals: client inserts own" on public.saved_meals;
create policy "saved meals: client inserts own" on public.saved_meals for insert with check (client_id = auth.uid());
drop policy if exists "saved meals: client updates own" on public.saved_meals;
create policy "saved meals: client updates own" on public.saved_meals for update using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "saved meals: client deletes own" on public.saved_meals;
create policy "saved meals: client deletes own" on public.saved_meals for delete using (client_id = auth.uid());
drop policy if exists "trial over: read only" on public.saved_meals;
create policy "trial over: read only" on public.saved_meals as restrictive for insert to authenticated with check (public.can_add());
