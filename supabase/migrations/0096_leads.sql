-- 0096: lead tracker (Adam, 22 Dec 2026). People a coach is talking to who aren't clients yet, and when to
-- follow each one up. Shown at Clients > Leads. In the app only: no emails or alerts.
--
--   * leads       one row per person: name, how to reach them (Instagram handle or email only), where they found
--                 the coach, what they want, the stage, and the date to follow up next.
--   * lead_notes  dated notes on a lead.
--
-- Each coach is a separate business (0078): only coaches in the same business see their leads and notes.
-- Clients and other coaches never do. Leads marked lost can be deleted after a set time (api/cron/leads).
--
-- Needs 0078. Safe to run more than once. Main database only.

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default public.default_coach_id() references public.coaches (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  contact text check (contact is null or char_length(contact) <= 160),   -- @handle or email
  source text not null default 'other' check (source in ('instagram', 'facebook', 'referral', 'website', 'other')),
  wants text check (wants is null or char_length(wants) <= 200),
  stage text not null default 'new' check (stage in ('new', 'chatting', 'trial', 'won', 'lost')),
  stage_on date not null default current_date,                            -- when it moved to this stage
  next_on date,                                                           -- follow up on; null once won or lost
  last_on date,                                                           -- last followed up; null if not yet
  created_at timestamptz not null default now(),
  unique (id, coach_id)
);
create index if not exists leads_coach on public.leads (coach_id, stage, next_on);
create index if not exists leads_lost on public.leads (stage_on) where stage = 'lost';

create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null,
  coach_id uuid not null default public.default_coach_id(),
  noted_on date not null default current_date,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  -- A note always belongs to the same business as its lead.
  foreign key (lead_id, coach_id) references public.leads (id, coach_id) on delete cascade
);
create index if not exists lead_notes_lead on public.lead_notes (lead_id, noted_on desc);

alter table public.leads enable row level security;
alter table public.lead_notes enable row level security;

drop policy if exists "leads: own business" on public.leads;
create policy "leads: own business" on public.leads for all
  using (public.is_coach_of(coach_id)) with check (public.is_coach_of(coach_id));
drop policy if exists "lead notes: own business" on public.lead_notes;
create policy "lead notes: own business" on public.lead_notes for all
  using (public.is_coach_of(coach_id)) with check (public.is_coach_of(coach_id));

grant select, insert, update, delete on public.leads, public.lead_notes to authenticated;
grant all on public.leads, public.lead_notes to service_role;
