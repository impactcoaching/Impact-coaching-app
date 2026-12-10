-- Scheduled messages: the coach writes a message now and it goes out later.
--
-- - scheduled_messages: one-off messages to one or more clients (each gets their own copy in their
--   normal chat) or to a group chat, at a date and time. "Their time" (zone null) means at that hour
--   where each client lives (profiles.time_zone); otherwise at that hour in the coach's zone.
-- - message_sequences + sequence_steps: the coach's own sequences ("Day 3 at 7 am: how's it going?").
--   A sequence starts for a client when the coach accepts them, when they sign up, or when the coach
--   adds them by hand (sequence_enrolments). Steps go out at the client's own time.
-- - checkin_nudges: one per business. On a client's check-in day, if they haven't checked in lately,
--   send the coach's message at a set time (their time). client_settings.checkin_nudge turns it off
--   for one client.
-- - scheduled_sends: a record of everything sent, so nothing goes twice. Email copies wait here
--   (email_status 'pending') for the app to send through Resend.
--
-- public.run_scheduled_messages() does the sending. pg_cron runs it every 5 minutes (set up at the
-- bottom). Nothing here alerts the coach: replies land in the normal inbox.
--
-- Run after 0086, on the MAIN database. Safe to run more than once.

-- ---------- tables ----------

create table if not exists public.scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade default public.default_coach_id(),
  sender_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  client_ids uuid[] not null default '{}',
  group_id uuid references public.chat_groups (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  send_on date not null,
  send_time time not null,
  zone text,                                  -- null = each client's own time zone
  email boolean not null default false,
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (group_id is not null or cardinality(client_ids) > 0),
  check (group_id is null or zone is not null)
);
create index if not exists scheduled_messages_coach on public.scheduled_messages (coach_id, status, send_on);

create table if not exists public.message_sequences (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade default public.default_coach_id(),
  name text not null check (char_length(name) between 1 and 60),
  starts_on text not null default 'accept' check (starts_on in ('accept', 'signup', 'manual')),
  active boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists message_sequences_coach on public.message_sequences (coach_id);

create table if not exists public.sequence_steps (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references public.message_sequences (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade default public.default_coach_id(),
  day_offset int not null default 0 check (day_offset between 0 and 365),
  send_time time not null default '07:00',
  body text not null check (char_length(body) between 1 and 4000),
  email boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists sequence_steps_sequence on public.sequence_steps (sequence_id, day_offset);

create table if not exists public.sequence_enrolments (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references public.message_sequences (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade default public.default_coach_id(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  stopped_at timestamptz,
  unique (sequence_id, client_id)
);
create index if not exists sequence_enrolments_client on public.sequence_enrolments (client_id);

create table if not exists public.checkin_nudges (
  coach_id uuid primary key references public.coaches (id) on delete cascade default public.default_coach_id(),
  enabled boolean not null default false,
  send_time time not null default '17:00',
  body text not null default 'Hey {first name}, it''s check-in day! It only takes a few minutes: weigh-in, photos and how the week went.'
    check (char_length(body) between 1 and 4000),
  email boolean not null default false,
  skip_days int not null default 4 check (skip_days between 1 and 7),
  updated_at timestamptz not null default now()
);

create table if not exists public.scheduled_sends (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  kind text not null check (kind in ('one_off', 'step', 'nudge')),
  ref_id uuid not null,                       -- scheduled_messages.id, sequence_steps.id or the coach id (nudge)
  client_id uuid references public.profiles (id) on delete cascade,
  group_id uuid references public.chat_groups (id) on delete cascade,
  for_date date not null default '2000-01-01', -- the client's check-in day, for nudges
  body text not null,
  email_status text not null default 'none' check (email_status in ('none', 'pending', 'sending', 'sent', 'failed')),
  email_error text,
  created_at timestamptz not null default now()
);
create unique index if not exists scheduled_sends_once
  on public.scheduled_sends (kind, ref_id, coalesce(client_id, group_id), for_date);
create index if not exists scheduled_sends_email on public.scheduled_sends (email_status) where email_status in ('pending', 'sending');
create index if not exists scheduled_sends_coach on public.scheduled_sends (coach_id, created_at desc);

alter table public.client_settings add column if not exists checkin_nudge boolean not null default true;

-- ---------- row level security: only the business's own coaches; clients never see these ----------

alter table public.scheduled_messages enable row level security;
alter table public.message_sequences enable row level security;
alter table public.sequence_steps enable row level security;
alter table public.sequence_enrolments enable row level security;
alter table public.checkin_nudges enable row level security;
alter table public.scheduled_sends enable row level security;

drop policy if exists "scheduled_messages: own coach" on public.scheduled_messages;
create policy "scheduled_messages: own coach" on public.scheduled_messages for all
  using (public.is_coach_of(coach_id))
  with check (
    public.is_coach_of(coach_id) and sender_id = auth.uid()
    and client_ids <@ (select public.my_client_ids())::uuid[]
    and (group_id is null or exists (select 1 from public.chat_groups g where g.id = group_id and g.coach_id = scheduled_messages.coach_id))
  );

drop policy if exists "message_sequences: own coach" on public.message_sequences;
create policy "message_sequences: own coach" on public.message_sequences for all
  using (public.is_coach_of(coach_id)) with check (public.is_coach_of(coach_id));

drop policy if exists "sequence_steps: own coach" on public.sequence_steps;
create policy "sequence_steps: own coach" on public.sequence_steps for all
  using (public.is_coach_of(coach_id))
  with check (public.is_coach_of(coach_id)
    and exists (select 1 from public.message_sequences q where q.id = sequence_id and q.coach_id = sequence_steps.coach_id));

drop policy if exists "sequence_enrolments: own coach" on public.sequence_enrolments;
create policy "sequence_enrolments: own coach" on public.sequence_enrolments for all
  using (public.is_coach_of(coach_id))
  with check (public.is_coach_of(coach_id) and public.is_my_client(client_id)
    and exists (select 1 from public.message_sequences q where q.id = sequence_id and q.coach_id = sequence_enrolments.coach_id));

drop policy if exists "checkin_nudges: own coach" on public.checkin_nudges;
create policy "checkin_nudges: own coach" on public.checkin_nudges for all
  using (public.is_coach_of(coach_id)) with check (public.is_coach_of(coach_id));

-- The record of sends is written only by run_scheduled_messages(); coaches read their own.
drop policy if exists "scheduled_sends: own coach reads" on public.scheduled_sends;
create policy "scheduled_sends: own coach reads" on public.scheduled_sends for select using (public.is_coach_of(coach_id));

grant select, insert, update, delete on public.scheduled_messages, public.message_sequences, public.sequence_steps,
  public.sequence_enrolments, public.checkin_nudges to authenticated;
grant select on public.scheduled_sends to authenticated;
grant all on public.scheduled_messages, public.message_sequences, public.sequence_steps,
  public.sequence_enrolments, public.checkin_nudges, public.scheduled_sends to service_role;

-- ---------- helpers ----------

-- A time zone Postgres knows, or London. A bad value in a profile must never stop the sending.
create or replace function public.safe_zone(tz text) returns text
language sql stable set search_path = public as $$
  select coalesce((select name from pg_catalog.pg_timezone_names where name = nullif(trim(tz), '') limit 1), 'Europe/London');
$$;

-- {first name} becomes the client's first name ("there" if we don't know it).
create or replace function public.fill_first_name(body text, full_name text) returns text
language sql immutable as $$
  select replace(body, '{first name}', coalesce(nullif(split_part(trim(coalesce(full_name, '')), ' ', 1), ''), 'there'));
$$;

-- ---------- sequences start by themselves ----------

create or replace function public.start_message_sequences() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role <> 'client' or new.coach_id is null or new.status::text in ('ended', 'self_guided') then
    return new;
  end if;
  -- The coach accepts them (or adds them as a client straight away).
  if new.status::text = 'active' and (tg_op = 'INSERT' or old.status::text is distinct from 'active') then
    insert into public.sequence_enrolments (sequence_id, coach_id, client_id)
    select q.id, q.coach_id, new.id from public.message_sequences q
    where q.coach_id = new.coach_id and q.active and q.starts_on = 'accept'
    on conflict (sequence_id, client_id) do nothing;
  end if;
  -- They finish signing up.
  if new.status::text <> 'signing_up' and (tg_op = 'INSERT' or old.status::text = 'signing_up') then
    insert into public.sequence_enrolments (sequence_id, coach_id, client_id)
    select q.id, q.coach_id, new.id from public.message_sequences q
    where q.coach_id = new.coach_id and q.active and q.starts_on = 'signup'
    on conflict (sequence_id, client_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_start_sequences on public.profiles;
create trigger profiles_start_sequences after insert or update of status on public.profiles
  for each row execute function public.start_message_sequences();

-- ---------- the sender ----------

create or replace function public.run_scheduled_messages() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
  emails int := 0;
  url text;
begin
  -- One run at a time.
  if not pg_try_advisory_xact_lock(870087) then
    return 0;
  end if;

  -- 1. One-off messages to clients: each client gets their own copy when it's due for them.
  for r in
    select s.id, s.coach_id, s.sender_id, s.email, p.id as client_id, public.fill_first_name(s.body, p.full_name) as body
    from public.scheduled_messages s
    cross join lateral unnest(s.client_ids) as c(id)
    join public.profiles p on p.id = c.id and p.coach_id = s.coach_id and p.status::text <> 'ended'
    where s.status = 'scheduled' and s.group_id is null
      and ((s.send_on + s.send_time) at time zone public.safe_zone(coalesce(s.zone, p.time_zone))) <= now()
      and public.coach_access(s.coach_id) <> 'locked'
      and not exists (select 1 from public.scheduled_sends d where d.kind = 'one_off' and d.ref_id = s.id and d.client_id = p.id)
  loop
    insert into public.messages (client_id, sender_id, body) values (r.client_id, r.sender_id, r.body);
    insert into public.scheduled_sends (coach_id, kind, ref_id, client_id, body, email_status)
    values (r.coach_id, 'one_off', r.id, r.client_id, r.body, case when r.email then 'pending' else 'none' end);
    n := n + 1;
    if r.email then emails := emails + 1; end if;
  end loop;

  -- 2. One-off messages to a group chat.
  for r in
    select s.id, s.coach_id, s.sender_id, s.group_id, s.body
    from public.scheduled_messages s
    join public.chat_groups g on g.id = s.group_id and g.coach_id = s.coach_id
    where s.status = 'scheduled'
      and ((s.send_on + s.send_time) at time zone public.safe_zone(s.zone)) <= now()
      and public.coach_access(s.coach_id) <> 'locked'
      and not exists (select 1 from public.scheduled_sends d where d.kind = 'one_off' and d.ref_id = s.id and d.group_id = s.group_id)
  loop
    insert into public.group_messages (group_id, sender_id, body) values (r.group_id, r.sender_id, replace(r.body, '{first name}', 'everyone'));
    insert into public.scheduled_sends (coach_id, kind, ref_id, group_id, body) values (r.coach_id, 'one_off', r.id, r.group_id, r.body);
    n := n + 1;
  end loop;

  -- One-offs are done once nobody is left waiting for their copy.
  update public.scheduled_messages s set status = 'sent', sent_at = now()
  where s.status = 'scheduled'
    and case
      when s.group_id is not null then exists (select 1 from public.scheduled_sends d where d.kind = 'one_off' and d.ref_id = s.id)
      else not exists (
        select 1 from unnest(s.client_ids) as c(id)
        join public.profiles p on p.id = c.id and p.coach_id = s.coach_id and p.status::text <> 'ended'
        where not exists (select 1 from public.scheduled_sends d where d.kind = 'one_off' and d.ref_id = s.id and d.client_id = p.id))
    end;

  -- 3. Sequence steps: "Day N at HH:MM" counted from the day the sequence started, in the client's time.
  -- Day 0 never goes before the client joined it. A step added later doesn't go out for days already
  -- gone, and anything more than 3 days late (the sender was down) is skipped rather than sent stale.
  for r in
    select st.id as step_id, q.coach_id, st.email, p.id as client_id, public.fill_first_name(st.body, p.full_name) as body
    from public.sequence_enrolments e
    join public.message_sequences q on q.id = e.sequence_id and q.active and q.coach_id = e.coach_id
    join public.sequence_steps st on st.sequence_id = q.id
    join public.profiles p on p.id = e.client_id and p.coach_id = q.coach_id and p.status::text not in ('ended', 'self_guided')
    cross join lateral (select public.safe_zone(p.time_zone) as tz) z
    cross join lateral (
      select (((e.started_at at time zone z.tz)::date + st.day_offset) + st.send_time) at time zone z.tz as due
    ) d0
    cross join lateral (select case when st.day_offset = 0 then greatest(d0.due, e.started_at) else d0.due end as due) d
    where e.stopped_at is null
      and d.due <= now()
      and d.due >= st.created_at - interval '5 minutes'
      and d.due > now() - interval '3 days'
      and public.coach_access(q.coach_id) <> 'locked'
      and not exists (select 1 from public.scheduled_sends x where x.kind = 'step' and x.ref_id = st.id and x.client_id = p.id)
  loop
    insert into public.messages (client_id, sender_id, body) values (r.client_id, r.coach_id, r.body);
    insert into public.scheduled_sends (coach_id, kind, ref_id, client_id, body, email_status)
    values (r.coach_id, 'step', r.step_id, r.client_id, r.body, case when r.email then 'pending' else 'none' end);
    n := n + 1;
    if r.email then emails := emails + 1; end if;
  end loop;

  -- 4. Check-in nudges: on the client's check-in day (1 = Monday), from the set time until 3 hours
  -- after it, if they haven't checked in within skip_days. Once per check-in day.
  for r in
    select n0.coach_id, n0.email, p.id as client_id, public.fill_first_name(n0.body, p.full_name) as body, l.day
    from public.checkin_nudges n0
    join public.profiles p on p.coach_id = n0.coach_id and p.role = 'client' and p.status::text in ('active', 'trial')
    join public.client_settings cs on cs.client_id = p.id and cs.checkin_day is not null and cs.checkin_nudge
    cross join lateral (select (now() at time zone public.safe_zone(p.time_zone)) as t) lt
    cross join lateral (select lt.t::date as day, lt.t::time as tm) l
    where n0.enabled
      and extract(isodow from lt.t) = cs.checkin_day
      and l.tm >= n0.send_time and (l.tm - n0.send_time) < interval '3 hours'
      and public.coach_access(n0.coach_id) <> 'locked'
      and not exists (select 1 from public.checkins c where c.client_id = p.id and c.created_at > now() - make_interval(days => n0.skip_days))
      and not exists (select 1 from public.scheduled_sends x where x.kind = 'nudge' and x.client_id = p.id and x.for_date = l.day)
  loop
    insert into public.messages (client_id, sender_id, body) values (r.client_id, r.coach_id, r.body);
    insert into public.scheduled_sends (coach_id, kind, ref_id, client_id, for_date, body, email_status)
    values (r.coach_id, 'nudge', r.coach_id, r.client_id, r.day, r.body, case when r.email then 'pending' else 'none' end);
    n := n + 1;
    if r.email then emails := emails + 1; end if;
  end loop;

  -- Email copies: ask the app to send them (it reads the 'pending' rows). Needs pg_net; without it the
  -- app's daily job sends them instead.
  if emails > 0 and exists (select 1 from pg_extension where extname = 'pg_net') then
    url := coalesce(
      (select nullif(trim(value), '') from public.platform_settings where key = 'scheduled_email_url'),
      'https://www.impactcoachingapp.com/api/cron/scheduled-email');
    begin
      execute 'select net.http_get($1)' using url;
    exception when others then
      null; -- the daily job picks them up
    end;
  end if;

  return n;
end;
$$;

-- The app's email job takes waiting emails (so two runs never send the same one).
create or replace function public.claim_scheduled_emails(max_rows int default 50)
returns table (id uuid, coach_id uuid, client_id uuid, body text)
language sql security definer set search_path = public as $$
  update public.scheduled_sends s set email_status = 'sending'
  where s.id in (
    select x.id from public.scheduled_sends x
    where x.email_status = 'pending'
       or (x.email_status = 'sending' and x.created_at < now() - interval '1 hour')
    order by x.created_at limit max_rows
    for update skip locked)
  returning s.id, s.coach_id, s.client_id, s.body;
$$;

revoke all on function public.run_scheduled_messages() from public, anon;
revoke all on function public.claim_scheduled_emails(int) from public, anon, authenticated;
revoke all on function public.start_message_sequences() from public, anon, authenticated;
-- Coaches may run it ("Send now"): it only ever sends what is already due.
grant execute on function public.run_scheduled_messages() to authenticated, service_role;
grant execute on function public.claim_scheduled_emails(int) to service_role;
grant execute on function public.safe_zone(text), public.fill_first_name(text, text) to authenticated, service_role;

-- ---------- every 5 minutes ----------
-- pg_cron and pg_net come with Supabase (Database > Extensions). This turns them on and adds the job.
-- If either line errors, turn them on in Supabase > Database > Extensions instead and run the rest again.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
grant usage on schema cron to postgres;
select cron.schedule('scheduled-messages', '*/5 * * * *', 'select public.run_scheduled_messages()');
