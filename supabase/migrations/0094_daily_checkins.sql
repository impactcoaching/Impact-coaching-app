-- 0094: daily mini check-ins (Adam, 16 Dec 2026 NZ, from a client's idea).
-- A client scores their day in a few taps from Home (the same 1-10 scores as the weekly check-in, plus an
-- optional note). On their check-in day the week's entries are gathered into the main check-in: the scores
-- start at the week's averages and the notes are shown, so nothing is typed twice.
--
--   * One row per client per day. The client adds and changes their own; their own coach can read them.
--   * Nothing alerts the coach. Turned off per coach or client with the "daily" feature switch (0075).
--
-- Needs 0078 (coach separation) and 0068 (can_add). Safe to run more than once. Main database only.

create table if not exists public.daily_checkins (
  client_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  scores jsonb not null default '{}'::jsonb check (jsonb_typeof(scores) = 'object'), -- {"energy": 7, "mood": 8}
  note text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (client_id, log_date)
);
create index if not exists daily_checkins_updated on public.daily_checkins (client_id, updated_at);

alter table public.daily_checkins enable row level security;
drop policy if exists "daily checkins: read own or my coach" on public.daily_checkins;
drop policy if exists "daily checkins: client inserts own" on public.daily_checkins;
drop policy if exists "daily checkins: client updates own" on public.daily_checkins;
drop policy if exists "daily checkins: client deletes own" on public.daily_checkins;
drop policy if exists "trial over: read only" on public.daily_checkins;
create policy "daily checkins: read own or my coach" on public.daily_checkins for select
  using (client_id = auth.uid() or client_id = any ((select public.my_client_ids())::uuid[]));
create policy "daily checkins: client inserts own" on public.daily_checkins for insert with check (client_id = auth.uid());
create policy "daily checkins: client updates own" on public.daily_checkins for update using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "daily checkins: client deletes own" on public.daily_checkins for delete using (client_id = auth.uid());
-- A finished trial or stopped subscription can look but not add (same as other logs).
create policy "trial over: read only" on public.daily_checkins as restrictive for insert to authenticated with check (public.can_add());

grant select, insert, update, delete on public.daily_checkins to authenticated;
grant all on public.daily_checkins to service_role;
