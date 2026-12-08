-- Feature switches: the coach turns parts of the app on or off for everyone,
-- and can set any switch differently for one client (Same / On / Off).
--
-- coach_settings.features      {"cardio": false, ...}  for everyone
-- client_settings.features     {"cardio": true, ...}   one client's differences
-- A key that isn't there means ON, so nothing changes until a switch is flicked
-- and new features arrive switched on. Switching off hides, it never deletes.
--
-- Run after 0074, on BOTH databases (main app and coach-trial). Safe to run more than once.

create table if not exists public.coach_settings (
  id boolean primary key default true check (id),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  updated_at timestamptz not null default now()
);
insert into public.coach_settings (id) values (true) on conflict (id) do nothing;

alter table public.coach_settings enable row level security;

-- Everyone signed in reads it (clients need it to know what to show); only the coach changes it.
drop policy if exists "coach_settings: read" on public.coach_settings;
create policy "coach_settings: read" on public.coach_settings for select using (auth.uid() is not null);
drop policy if exists "coach_settings: coach writes" on public.coach_settings;
create policy "coach_settings: coach writes" on public.coach_settings for all
  using (public.is_coach()) with check (public.is_coach());

grant select, insert, update on public.coach_settings to authenticated;

-- Per client. client_settings is already read own / coach writes (0006).
alter table public.client_settings add column if not exists features jsonb not null default '{}'::jsonb;
