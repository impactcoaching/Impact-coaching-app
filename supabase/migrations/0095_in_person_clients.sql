-- 0095: in-person, online or both (Adam, 21 Dec 2026 NZ). A coach now trains some clients face to face in a gym.
-- The coach onboards a client from Clients > Onboard a client: a consult, the sign-up questions, and then options
-- that depend on how they're coached.
--
--   * client_settings.coaching       'online' (everyone so far), 'in_person' or 'both'.
--   * client_settings.sessions       in-person session times: {"mode":"fixed"|"book","days":[2,4],"time":"07:00",
--                                    "minutes":45,"place":"...","late_hours":24,"next_on":"2026-12-24","next_time":"07:00"}.
--   * client_settings.checkin_weeks  1 = check-in every week (as now), 2 = every two weeks.
--   * coach_settings.pt_prices       the coach's in-person prices: {"single":7500,"pack":27000,"pack_size":4,
--                                    "minutes":45,"currency":"nzd"} (amounts in cents/pence).
--   * client_consults                the consult: the coach's notes on the client's goals, history and life.
--                                    Coach only: the client never reads it.
--   * session_packs                  sessions bought (a pack, or one session) and used outside a logged workout
--                                    (a late cancellation, as a row of -1). Sessions left = the sum of these
--                                    minus workouts the coach has logged with them since the first row.
--
-- Needs 0078 (coach separation) and 0071 (workout_logs.logged_by). Safe to run more than once. Main database only.

alter table public.client_settings add column if not exists coaching text not null default 'online';
alter table public.client_settings add column if not exists sessions jsonb;
alter table public.client_settings add column if not exists checkin_weeks int not null default 1;
alter table public.client_settings drop constraint if exists client_settings_coaching_valid;
alter table public.client_settings add constraint client_settings_coaching_valid check (coaching in ('online', 'in_person', 'both'));
alter table public.client_settings drop constraint if exists client_settings_sessions_valid;
alter table public.client_settings add constraint client_settings_sessions_valid check (sessions is null or jsonb_typeof(sessions) = 'object');
alter table public.client_settings drop constraint if exists client_settings_checkin_weeks_valid;
alter table public.client_settings add constraint client_settings_checkin_weeks_valid check (checkin_weeks in (1, 2));

alter table public.coach_settings add column if not exists pt_prices jsonb;
alter table public.coach_settings drop constraint if exists coach_settings_pt_prices_valid;
alter table public.coach_settings add constraint coach_settings_pt_prices_valid check (pt_prices is null or jsonb_typeof(pt_prices) = 'object');

-- ---------- the consult (coach only) ----------
create table if not exists public.client_consults (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists client_consults_touch on public.client_consults;
create trigger client_consults_touch before update on public.client_consults for each row execute function public.touch_updated_at();

alter table public.client_consults enable row level security;
drop policy if exists "client consults: their coach only" on public.client_consults;
-- Only the client's own coach. The client doesn't read the coach's notes about them.
create policy "client consults: their coach only" on public.client_consults for all
  using (client_id = any ((select public.my_client_ids())::uuid[]))
  with check (client_id = any ((select public.my_client_ids())::uuid[]));
grant select, insert, update, delete on public.client_consults to authenticated;
grant all on public.client_consults to service_role;

-- ---------- in-person sessions bought and used ----------
create table if not exists public.session_packs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'pack' check (kind in ('pack', 'single', 'late')),
  sessions int not null check (sessions between -10 and 100),
  amount int check (amount is null or amount between 0 and 10000000),          -- cents/pence; null for a late cancellation
  currency text not null default 'nzd' check (currency in ('gbp', 'nzd', 'aud', 'usd', 'eur', 'cad')),
  method text not null default 'bank' check (method in ('card', 'bank', 'none')),
  paid_at timestamptz,
  note text check (note is null or char_length(note) <= 200),
  stripe_session_id text,
  created_at timestamptz not null default now()
);
create index if not exists session_packs_client on public.session_packs (client_id, created_at);

alter table public.session_packs enable row level security;
drop policy if exists "session packs: read own or my coach" on public.session_packs;
drop policy if exists "session packs: my coach writes" on public.session_packs;
create policy "session packs: read own or my coach" on public.session_packs for select
  using (client_id = auth.uid() or client_id = any ((select public.my_client_ids())::uuid[]));
-- Only the coach adds, changes or removes them. Paying by card is marked by the server (Stripe's message).
create policy "session packs: my coach writes" on public.session_packs for all
  using (client_id = any ((select public.my_client_ids())::uuid[]))
  with check (client_id = any ((select public.my_client_ids())::uuid[]));
grant select, insert, update, delete on public.session_packs to authenticated;
grant all on public.session_packs to service_role;
