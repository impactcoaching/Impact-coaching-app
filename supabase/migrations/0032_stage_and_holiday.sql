-- Stand-out features (30 Nov 2026): posing practice, prep roadmap, recovery after a show, holiday mode.
--   * client_settings gets: show_date, posing_sessions, posing_minutes, posing_hold_s (all set by Adam).
--   * posing_logs: a practice session. Client adds their own, Adam sees all.
--   * posing_rounds: a filmed posing round sent to Adam, with his pose-by-pose feedback and video reply.
--   * prep_tasks: the show checklist (federation card, tan, suit...). Starter list per class.
--   * recovery_plans: Adam's weekly calorie steps after a show. recovery_checks: the client's weekly feel check.
--   * holidays: dates away, where they'll train, how strict food is. Clients set their own.
-- Every table: client sees their own rows, Adam (public.is_coach()) sees all. Safe to run more than once.

-- ---------- Adam's settings per client ----------
alter table public.client_settings add column if not exists show_date date;
alter table public.client_settings add column if not exists posing_sessions int;
alter table public.client_settings add column if not exists posing_minutes int;
alter table public.client_settings add column if not exists posing_hold_s int not null default 20;
alter table public.client_settings drop constraint if exists client_settings_posing_valid;
alter table public.client_settings add constraint client_settings_posing_valid check (
  (posing_sessions is null or posing_sessions between 1 and 14)
  and (posing_minutes is null or posing_minutes between 1 and 120)
  and posing_hold_s between 5 and 120);

-- ---------- posing practice ----------
create table if not exists public.posing_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  minutes int not null check (minutes between 1 and 240),
  created_at timestamptz not null default now()
);
create index if not exists posing_logs_client on public.posing_logs (client_id, log_date desc);
alter table public.posing_logs enable row level security;
drop policy if exists "posing logs: read own or coach" on public.posing_logs;
drop policy if exists "posing logs: client inserts own" on public.posing_logs;
drop policy if exists "posing logs: client or coach deletes" on public.posing_logs;
create policy "posing logs: read own or coach" on public.posing_logs for select using (client_id = auth.uid() or public.is_coach());
create policy "posing logs: client inserts own" on public.posing_logs for insert with check (client_id = auth.uid());
create policy "posing logs: client or coach deletes" on public.posing_logs for delete using (client_id = auth.uid() or public.is_coach());

-- Videos live in the existing private buckets: the client's round in set-videos/<client id>/,
-- Adam's reply in checkin-replies/<client id>/. No new buckets.
create table if not exists public.posing_rounds (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  video_path text not null check (char_length(video_path) <= 300),
  client_note text check (char_length(client_note) <= 1000),
  created_at timestamptz not null default now(),
  feedback jsonb not null default '{}'::jsonb check (jsonb_typeof(feedback) = 'object'), -- {"Back pose": "work"}
  coach_note text check (char_length(coach_note) <= 4000),
  reply_video_path text check (char_length(reply_video_path) <= 300),
  replied_at timestamptz
);
create index if not exists posing_rounds_client on public.posing_rounds (client_id, created_at desc);
alter table public.posing_rounds enable row level security;
drop policy if exists "posing rounds: read own or coach" on public.posing_rounds;
drop policy if exists "posing rounds: client inserts own" on public.posing_rounds;
drop policy if exists "posing rounds: coach updates" on public.posing_rounds;
drop policy if exists "posing rounds: client or coach deletes" on public.posing_rounds;
create policy "posing rounds: read own or coach" on public.posing_rounds for select using (client_id = auth.uid() or public.is_coach());
create policy "posing rounds: client inserts own" on public.posing_rounds for insert
  with check (client_id = auth.uid() and replied_at is null and reply_video_path is null and coach_note is null);
create policy "posing rounds: coach updates" on public.posing_rounds for update using (public.is_coach());
create policy "posing rounds: client or coach deletes" on public.posing_rounds for delete
  using (public.is_coach() or (client_id = auth.uid() and replied_at is null));

-- ---------- prep roadmap: the show checklist ----------
create table if not exists public.prep_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  detail text check (char_length(detail) <= 300),
  weeks_out int check (weeks_out between 0 and 52),   -- due this many weeks before the show
  position int not null default 0,
  source text not null default 'template' check (source in ('template', 'coach', 'client')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists prep_tasks_client on public.prep_tasks (client_id, weeks_out desc);
alter table public.prep_tasks enable row level security;
drop policy if exists "prep tasks: read own or coach" on public.prep_tasks;
drop policy if exists "prep tasks: client adds own" on public.prep_tasks;
drop policy if exists "prep tasks: client or coach updates" on public.prep_tasks;
drop policy if exists "prep tasks: client deletes own items, coach any" on public.prep_tasks;
create policy "prep tasks: read own or coach" on public.prep_tasks for select using (client_id = auth.uid() or public.is_coach());
-- Clients can add their own items, and the starter list is copied in the first time they open My prep.
create policy "prep tasks: client adds own" on public.prep_tasks for insert
  with check (public.is_coach() or (client_id = auth.uid() and source in ('template', 'client')));
create policy "prep tasks: client or coach updates" on public.prep_tasks for update
  using (client_id = auth.uid() or public.is_coach()) with check (client_id = auth.uid() or public.is_coach());
create policy "prep tasks: client deletes own items, coach any" on public.prep_tasks for delete
  using (public.is_coach() or (client_id = auth.uid() and source = 'client'));

-- ---------- recovery after a show ----------
create table if not exists public.recovery_plans (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  start_date date not null,
  weeks int not null default 8 check (weeks between 1 and 20),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 20), -- [{"kcal": 1750, "note": "..."}] one per week
  expected_low numeric(5,1) check (expected_low between 25 and 350),
  expected_high numeric(5,1) check (expected_high between 25 and 350),
  is_live boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.recovery_plans enable row level security;
drop policy if exists "recovery plans: client reads own live, coach all" on public.recovery_plans;
drop policy if exists "recovery plans: coach writes" on public.recovery_plans;
drop policy if exists "recovery plans: coach updates" on public.recovery_plans;
drop policy if exists "recovery plans: coach deletes" on public.recovery_plans;
create policy "recovery plans: client reads own live, coach all" on public.recovery_plans for select
  using (public.is_coach() or (client_id = auth.uid() and is_live));
create policy "recovery plans: coach writes" on public.recovery_plans for insert with check (public.is_coach());
create policy "recovery plans: coach updates" on public.recovery_plans for update using (public.is_coach());
create policy "recovery plans: coach deletes" on public.recovery_plans for delete using (public.is_coach());

create table if not exists public.recovery_checks (
  client_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  hunger int not null check (hunger between 1 and 10),
  energy int not null check (energy between 1 and 10),
  mood int not null check (mood between 1 and 10),
  sleep int not null check (sleep between 1 and 10),
  period text check (period in ('yes', 'not_yet', 'not_tracking')),
  updated_at timestamptz not null default now(),
  primary key (client_id, week_start)
);
alter table public.recovery_checks enable row level security;
drop policy if exists "recovery checks: read own or coach" on public.recovery_checks;
drop policy if exists "recovery checks: client inserts own" on public.recovery_checks;
drop policy if exists "recovery checks: client updates own" on public.recovery_checks;
create policy "recovery checks: read own or coach" on public.recovery_checks for select using (client_id = auth.uid() or public.is_coach());
create policy "recovery checks: client inserts own" on public.recovery_checks for insert with check (client_id = auth.uid());
create policy "recovery checks: client updates own" on public.recovery_checks for update using (client_id = auth.uid()) with check (client_id = auth.uid());

-- ---------- holiday mode ----------
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  train text not null default 'hotel' check (train in ('hotel', 'none', 'full', 'rest')),
  food text not null default 'simple' check (food in ('track', 'simple', 'off')),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 60)
);
create index if not exists holidays_client on public.holidays (client_id, ends_on desc);
alter table public.holidays enable row level security;
drop policy if exists "holidays: read own or coach" on public.holidays;
drop policy if exists "holidays: client inserts own" on public.holidays;
drop policy if exists "holidays: client or coach updates" on public.holidays;
drop policy if exists "holidays: client or coach deletes" on public.holidays;
create policy "holidays: read own or coach" on public.holidays for select using (client_id = auth.uid() or public.is_coach());
create policy "holidays: client inserts own" on public.holidays for insert with check (client_id = auth.uid());
create policy "holidays: client or coach updates" on public.holidays for update
  using (client_id = auth.uid() or public.is_coach()) with check (client_id = auth.uid() or public.is_coach());
create policy "holidays: client or coach deletes" on public.holidays for delete using (client_id = auth.uid() or public.is_coach());

grant select, insert, update, delete on public.posing_logs, public.posing_rounds, public.prep_tasks,
  public.recovery_plans, public.recovery_checks, public.holidays to authenticated;

-- Someone whose free trial has ended can look but not add.
drop policy if exists "trial over: read only" on public.posing_logs;
drop policy if exists "trial over: read only" on public.posing_rounds;
drop policy if exists "trial over: read only" on public.holidays;
create policy "trial over: read only" on public.posing_logs as restrictive for insert to authenticated with check (public.can_add());
create policy "trial over: read only" on public.posing_rounds as restrictive for insert to authenticated with check (public.can_add());
create policy "trial over: read only" on public.holidays as restrictive for insert to authenticated with check (public.can_add());

-- Posing rounds are full-length phone videos, so let set videos go up to 200 MB too (Supabase Pro).
update storage.buckets set file_size_limit = 209715200 where id = 'set-videos';
