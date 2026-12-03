-- Client roadmaps (Adam, 3 Dec 2026 NZ): a timeline of phases (Off-season, Prep, Peak week, Reverse diet;
-- or Fat loss, Diet break, Maintenance...) plus milestones along the way.
--   * client_settings.roadmap_on: the client sees their roadmap only when Adam turns it on. Off by default.
--   * roadmap_phases: each phase starts on a date and runs until the next one starts. It can name the
--     programme, nutrition plan and check-in type that go with it; when it starts, those go live by
--     themselves (auto_switch), once (switched_at).
--   * roadmap_milestones: targets with an optional date and an optional target weight. Adam ticks them off.
-- Coach writes everything. Clients read their own rows only while their roadmap is on.
-- Run after 0065, on BOTH databases (main app and coach-trial). Safe to run more than once.

alter table public.client_settings add column if not exists roadmap_on boolean not null default false;

create table if not exists public.roadmap_phases (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'other' check (kind in ('offseason', 'prep', 'peak', 'reverse', 'fat_loss', 'diet_break', 'maintenance', 'build', 'other')),
  name text not null check (char_length(name) between 1 and 60),
  starts_on date not null,
  programme_id uuid references public.programmes (id) on delete set null,
  nutrition_plan_id uuid references public.nutrition_plans (id) on delete set null,
  checkin_module text check (checkin_module is null or checkin_module in ('general', 'fat_loss', 'off_season', 'prep_female', 'prep_male')),
  note text check (note is null or char_length(note) <= 1000),
  auto_switch boolean not null default true,
  switched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists roadmap_phases_client on public.roadmap_phases (client_id, starts_on);
drop trigger if exists roadmap_phases_touch on public.roadmap_phases;
create trigger roadmap_phases_touch before update on public.roadmap_phases for each row execute function public.touch_updated_at();

create table if not exists public.roadmap_milestones (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  due_on date,
  target_kg numeric(5,1) check (target_kg is null or target_kg between 20 and 400),
  start_kg numeric(5,1),   -- their weight when the target was set, so we know which way "to go" is
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists roadmap_milestones_client on public.roadmap_milestones (client_id, due_on);

-- Is this client's roadmap switched on? (Used by the read policies below.)
create or replace function public.roadmap_visible(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select roadmap_on from public.client_settings where client_id = cid), false);
$$;
grant execute on function public.roadmap_visible(uuid) to authenticated;

alter table public.roadmap_phases enable row level security;
drop policy if exists "roadmap_phases: client reads own when on, coach reads all" on public.roadmap_phases;
create policy "roadmap_phases: client reads own when on, coach reads all" on public.roadmap_phases for select
  using (public.is_coach() or (client_id = auth.uid() and public.roadmap_visible(client_id)));
drop policy if exists "roadmap_phases: coach writes" on public.roadmap_phases;
create policy "roadmap_phases: coach writes" on public.roadmap_phases for all
  using (public.is_coach()) with check (public.is_coach());

alter table public.roadmap_milestones enable row level security;
drop policy if exists "roadmap_milestones: client reads own when on, coach reads all" on public.roadmap_milestones;
create policy "roadmap_milestones: client reads own when on, coach reads all" on public.roadmap_milestones for select
  using (public.is_coach() or (client_id = auth.uid() and public.roadmap_visible(client_id)));
drop policy if exists "roadmap_milestones: coach writes" on public.roadmap_milestones;
create policy "roadmap_milestones: coach writes" on public.roadmap_milestones for all
  using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.roadmap_phases to authenticated;
grant select, insert, update, delete on public.roadmap_milestones to authenticated;
