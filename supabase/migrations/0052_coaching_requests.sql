-- Upgrade to coaching (Adam, 2 Dec 2026 NZ). A self-guided client can ask to join Lifestyle or Prep coaching. Nothing is
-- paid here: Adam looks at it on his Self-guided page, and Accept moves them to his clients and stops their Stripe
-- subscription. The Home prompt can be put off for 8 weeks with "Not now". Safe to run more than once.

create table if not exists public.coaching_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  plan text not null check (plan in ('lifestyle', 'prep')),
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists coaching_requests_one_open on public.coaching_requests (client_id) where status = 'open';
create index if not exists coaching_requests_status on public.coaching_requests (status, created_at);
alter table public.coaching_requests enable row level security;
drop policy if exists "coaching requests: read own or coach" on public.coaching_requests;
create policy "coaching requests: read own or coach" on public.coaching_requests for select using (client_id = auth.uid() or public.is_coach());
drop policy if exists "coaching requests: coach adds" on public.coaching_requests;
create policy "coaching requests: coach adds" on public.coaching_requests for insert with check (public.is_coach());
drop policy if exists "coaching requests: coach updates" on public.coaching_requests;
create policy "coaching requests: coach updates" on public.coaching_requests for update using (public.is_coach()) with check (public.is_coach());
drop policy if exists "coaching requests: coach deletes" on public.coaching_requests;
create policy "coaching requests: coach deletes" on public.coaching_requests for delete using (public.is_coach());
grant select, insert, update, delete on public.coaching_requests to authenticated;

-- "Not now" on the Home prompt.
alter table public.sg_plans add column if not exists upgrade_snoozed_until date;

-- The client asks (self-guided only). Clients write through these functions, never the table directly.
create or replace function public.request_coaching(p_plan text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.profiles where id = me and role = 'client' and status::text = 'self_guided') then return 'not_self_guided'; end if;
  if p_plan not in ('lifestyle', 'prep') then return 'bad_plan'; end if;
  if exists (select 1 from public.coaching_requests where client_id = me and status = 'open') then return 'already'; end if;
  insert into public.coaching_requests (client_id, plan, note) values (me, p_plan, nullif(left(trim(coalesce(p_note, '')), 1000), ''));
  return 'sent';
end $$;
revoke all on function public.request_coaching(text, text) from public, anon;
grant execute on function public.request_coaching(text, text) to authenticated;

create or replace function public.cancel_coaching_request() returns void
language sql security definer set search_path = public as $$
  update public.coaching_requests set status = 'cancelled', decided_at = now() where client_id = auth.uid() and status = 'open';
$$;
revoke all on function public.cancel_coaching_request() from public, anon;
grant execute on function public.cancel_coaching_request() to authenticated;

create or replace function public.snooze_upgrade_prompt() returns void
language sql security definer set search_path = public as $$
  update public.sg_plans set upgrade_snoozed_until = current_date + 56 where client_id = auth.uid();
$$;
revoke all on function public.snooze_upgrade_prompt() from public, anon;
grant execute on function public.snooze_upgrade_prompt() to authenticated;

-- Adam's Accept: self-guided becomes a coaching client. (The app stops their Stripe subscription.)
create or replace function public.coach_accept_coaching(client uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coach() then raise exception 'Only Adam can do this'; end if;
  update public.profiles set status = 'active' where id = client and role = 'client' and status::text = 'self_guided';
  if not found then return 'not_self_guided'; end if;
  update public.coaching_requests set status = 'accepted', decided_at = now() where client_id = client and status = 'open';
  return 'accepted';
end $$;
revoke all on function public.coach_accept_coaching(uuid) from public, anon;
grant execute on function public.coach_accept_coaching(uuid) to authenticated;
