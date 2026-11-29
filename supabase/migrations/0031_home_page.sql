-- A fuller client Home page (29 Nov 2026).
--   * weight_logs: a weigh-in any day. Clients see their own, Adam sees everyone's.
--   * habit_logs: ticks and counts for each habit, per day.
--   * home_prefs: which Home cards a client has switched on, and kg or stones for their weight.
--   * client_settings gets: habit_list (habits with a type, number, unit and "on Home" pin),
--     water_target_ml (a daily water target Adam sets, with or without a nutrition plan)
--     and weigh_ins (daily, check-in only, or off), all set by Adam only.
-- Safe to run more than once.

-- ---------- weigh-ins ----------
create table if not exists public.weight_logs (
  client_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  weight_kg numeric(5,1) not null check (weight_kg between 25 and 350),
  updated_at timestamptz not null default now(),
  primary key (client_id, log_date)
);
alter table public.weight_logs enable row level security;
drop policy if exists "weight logs: read own or coach" on public.weight_logs;
drop policy if exists "weight logs: client inserts own" on public.weight_logs;
drop policy if exists "weight logs: client updates own" on public.weight_logs;
drop policy if exists "weight logs: client or coach deletes" on public.weight_logs;
create policy "weight logs: read own or coach" on public.weight_logs for select using (client_id = auth.uid() or public.is_coach());
create policy "weight logs: client inserts own" on public.weight_logs for insert with check (client_id = auth.uid());
create policy "weight logs: client updates own" on public.weight_logs for update using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "weight logs: client or coach deletes" on public.weight_logs for delete using (client_id = auth.uid() or public.is_coach());

-- ---------- habit ticks and counts ----------
create table if not exists public.habit_logs (
  client_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  habit_id text not null check (char_length(habit_id) between 1 and 40),
  value numeric(7,1) not null default 0 check (value between 0 and 99999), -- 1 = ticked for tick habits
  updated_at timestamptz not null default now(),
  primary key (client_id, log_date, habit_id)
);
alter table public.habit_logs enable row level security;
drop policy if exists "habit logs: read own or coach" on public.habit_logs;
drop policy if exists "habit logs: client inserts own" on public.habit_logs;
drop policy if exists "habit logs: client updates own" on public.habit_logs;
drop policy if exists "habit logs: client or coach deletes" on public.habit_logs;
create policy "habit logs: read own or coach" on public.habit_logs for select using (client_id = auth.uid() or public.is_coach());
create policy "habit logs: client inserts own" on public.habit_logs for insert with check (client_id = auth.uid());
create policy "habit logs: client updates own" on public.habit_logs for update using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "habit logs: client or coach deletes" on public.habit_logs for delete using (client_id = auth.uid() or public.is_coach());

-- ---------- the client's own Home choices ----------
create table if not exists public.home_prefs (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  cards jsonb not null default '{}'::jsonb check (jsonb_typeof(cards) = 'object'), -- {"week": true, "goal": false}; missing = default
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'st')),
  updated_at timestamptz not null default now()
);
alter table public.home_prefs enable row level security;
drop policy if exists "home prefs: read own or coach" on public.home_prefs;
drop policy if exists "home prefs: client inserts own" on public.home_prefs;
drop policy if exists "home prefs: client updates own" on public.home_prefs;
create policy "home prefs: read own or coach" on public.home_prefs for select using (client_id = auth.uid() or public.is_coach());
create policy "home prefs: client inserts own" on public.home_prefs for insert with check (client_id = auth.uid());
create policy "home prefs: client updates own" on public.home_prefs for update using (client_id = auth.uid()) with check (client_id = auth.uid());

grant select, insert, update, delete on public.weight_logs, public.habit_logs, public.home_prefs to authenticated;

-- Someone whose free trial has ended can look but not add (same as food and workout logs).
drop policy if exists "trial over: read only" on public.weight_logs;
drop policy if exists "trial over: read only" on public.habit_logs;
create policy "trial over: read only" on public.weight_logs as restrictive for insert to authenticated with check (public.can_add());
create policy "trial over: read only" on public.habit_logs as restrictive for insert to authenticated with check (public.can_add());

-- ---------- Adam's settings per client (client_settings: client reads, coach writes) ----------
alter table public.client_settings add column if not exists habit_list jsonb not null default '[]'::jsonb;
alter table public.client_settings add column if not exists water_target_ml int;
alter table public.client_settings add column if not exists weigh_ins text not null default 'daily';
alter table public.client_settings drop constraint if exists client_settings_habit_list_valid;
alter table public.client_settings add constraint client_settings_habit_list_valid
  check (jsonb_typeof(habit_list) = 'array' and jsonb_array_length(habit_list) <= 12);
alter table public.client_settings drop constraint if exists client_settings_water_target_valid;
alter table public.client_settings add constraint client_settings_water_target_valid check (water_target_ml is null or water_target_ml between 250 and 10000);
alter table public.client_settings drop constraint if exists client_settings_weigh_ins_valid;
alter table public.client_settings add constraint client_settings_weigh_ins_valid check (weigh_ins in ('daily', 'checkin', 'off'));

-- Carry the existing habits (one line each) over as tick-off habits pinned to Home.
update public.client_settings s
set habit_list = (
  select coalesce(jsonb_agg(jsonb_build_object('id', 'h' || t.n, 'text', t.h, 'kind', 'tick', 'pinned', true) order by t.n), '[]'::jsonb)
  from unnest(s.habits) with ordinality as t(h, n)
)
where s.habit_list = '[]'::jsonb and coalesce(array_length(s.habits, 1), 0) > 0;
