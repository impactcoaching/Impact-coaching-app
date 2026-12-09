-- 0082: coach onboarding (shared multi-coach app, step 5).
--
-- - coaches.setup: the new coach's own "getting set up" ticks (home screen, features looked at, video watched,
--   sign-up link shared) and when they hid the checklist. The coach edits it themselves.
-- - platform_settings: a few settings the platform admin sets for every coach (the welcome video link).
--   Every coach can read them; only the platform admin changes them.
--
-- Run after 0081, on BOTH databases. Safe to run more than once.

alter table public.coaches add column if not exists setup jsonb not null default '{}'::jsonb;

create table if not exists public.platform_settings (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  value text check (value is null or char_length(value) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.platform_settings enable row level security;
drop policy if exists "platform settings: coaches read" on public.platform_settings;
create policy "platform settings: coaches read" on public.platform_settings for select
  using (public.is_coach_of(public.my_coach_id()) or public.is_platform_admin());
drop policy if exists "platform settings: admin writes" on public.platform_settings;
create policy "platform settings: admin writes" on public.platform_settings for all
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, insert, update, delete on public.platform_settings to authenticated;
