-- Gym classes, logged from the Classes card on Train.
-- A class is a cardio_logs row with class_type set (kind holds the class name).
-- Only cardio classes count towards the weekly cardio minutes; Adam sees every class.
-- Clients can save their own classes so they're one tap next time.

alter table public.cardio_logs
  add column if not exists class_type text check (class_type in ('cardio', 'weights', 'core', 'recovery'));

create table if not exists public.client_classes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  class_type text not null check (class_type in ('cardio', 'weights', 'core', 'recovery')),
  created_at timestamptz not null default now()
);
create unique index if not exists client_classes_name on public.client_classes (client_id, lower(name));

-- ---------- row level security: client sees own rows, coach sees all ----------
alter table public.client_classes enable row level security;
drop policy if exists "client classes: read own or coach" on public.client_classes;
drop policy if exists "client classes: client inserts own" on public.client_classes;
drop policy if exists "client classes: client updates own" on public.client_classes;
drop policy if exists "client classes: client or coach deletes" on public.client_classes;
drop policy if exists "trial over: read only" on public.client_classes;
create policy "client classes: read own or coach" on public.client_classes for select using (client_id = auth.uid() or public.is_coach());
create policy "client classes: client inserts own" on public.client_classes for insert with check (client_id = auth.uid());
create policy "client classes: client updates own" on public.client_classes for update using (client_id = auth.uid());
create policy "client classes: client or coach deletes" on public.client_classes for delete using (client_id = auth.uid() or public.is_coach());
create policy "trial over: read only" on public.client_classes as restrictive for insert to authenticated with check (public.can_add());

grant select, insert, update, delete on public.client_classes to authenticated;
