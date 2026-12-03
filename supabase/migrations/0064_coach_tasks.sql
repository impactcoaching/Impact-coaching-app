-- Coach tasks and reminders: Adam's own to-do list, each task optionally about one client,
-- with an optional due date and an optional repeat (weekly, fortnightly, monthly).
-- Shown in the app only (Dashboard, Tasks page, the client's Overview). No alerts, no emails.
--
-- These are the coach's private notes, so clients can't read them, even ones about themselves.
-- Run after 0063, on BOTH databases (main app and coach-trial). Safe to run more than once.

create table if not exists public.coach_tasks (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  note text check (note is null or char_length(note) <= 2000),
  due_on date,
  repeat text not null default 'none' check (repeat in ('none', 'weekly', 'fortnightly', 'monthly')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists coach_tasks_open on public.coach_tasks (due_on) where done_at is null;
create index if not exists coach_tasks_client on public.coach_tasks (client_id);

alter table public.coach_tasks enable row level security;

drop policy if exists "coach_tasks: coach only" on public.coach_tasks;
create policy "coach_tasks: coach only" on public.coach_tasks for all
  using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.coach_tasks to authenticated;
