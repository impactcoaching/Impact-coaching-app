-- Habits. Adam writes a short list of daily habits for each client (sleep, steps, protein at
-- every meal and so on). Clients see them on their Home page and in their plan PDF.
-- Stored on client_settings, which already has row level security:
-- the client reads their own row, only the coach (public.is_coach()) writes.

alter table public.client_settings
  add column if not exists habits text[] not null default '{}';

alter table public.client_settings
  drop constraint if exists client_settings_habits_valid;
alter table public.client_settings
  add constraint client_settings_habits_valid check (coalesce(array_length(habits, 1), 0) <= 12);
