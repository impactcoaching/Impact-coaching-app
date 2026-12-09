-- 0081: the platform owner's admin screen (/admin).
--
-- - Per business, set only by the platform admin: client cap, AI on or off, feature switches above the coach's own,
--   and a private note. Coaches can't change these (guard trigger).
-- - Announcements: a short note on every coach's dashboard.
-- - Audit log: every admin action, who and when. Written by the server; only the admin reads it.
-- - admin_coaches(): every business with counts only (clients, sign-ups), never client data.
--
-- Run after 0080, on BOTH databases. Safe to run more than once.

begin;

alter table public.coaches add column if not exists client_cap int not null default 50 check (client_cap between 0 and 1000);
alter table public.coaches add column if not exists ai_enabled boolean not null default true;
alter table public.coaches add column if not exists admin_features jsonb not null default '{}'::jsonb;
alter table public.coaches add column if not exists admin_note text check (admin_note is null or char_length(admin_note) <= 2000);

create or replace function public.guard_coach_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_platform_admin()
     and (new.id <> old.id or new.is_owner <> old.is_owner or new.status <> old.status
          or new.slug is distinct from old.slug or new.custom_domain is distinct from old.custom_domain
          or new.stripe_customer_id is distinct from old.stripe_customer_id
          or new.stripe_subscription_id is distinct from old.stripe_subscription_id
          or new.billing_status is distinct from old.billing_status
          or new.trial_ends_at is distinct from old.trial_ends_at
          or new.current_period_end is distinct from old.current_period_end
          or new.cancel_at_period_end is distinct from old.cancel_at_period_end
          or new.past_due_since is distinct from old.past_due_since
          or new.trial_used is distinct from old.trial_used
          or new.agreement_version is distinct from old.agreement_version
          or new.agreement_accepted_at is distinct from old.agreement_accepted_at
          or new.client_cap <> old.client_cap
          or new.ai_enabled <> old.ai_enabled
          or new.admin_features is distinct from old.admin_features
          or new.admin_note is distinct from old.admin_note) then
    raise exception 'Only the platform admin can change that';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- What the admin has switched off for my business, and whether AI is on: read by everyone in the business
-- (clients too, so their app hides what's off). Nothing else from the coaches row.
create or replace function public.my_business_limits() returns table (admin_features jsonb, ai_enabled boolean, client_cap int)
language sql stable security definer set search_path = public as $$
  select k.admin_features, k.ai_enabled, k.client_cap from public.coaches k where k.id = public.my_coach_id();
$$;
revoke all on function public.my_business_limits() from public;
grant execute on function public.my_business_limits() to authenticated;

-- Every business for the admin screen: counts only.
create or replace function public.admin_coaches()
returns table (id uuid, name text, slug text, custom_domain text, is_owner boolean, status text, billing_status text,
               trial_ends_at timestamptz, current_period_end timestamptz, past_due_since timestamptz, cancel_at_period_end boolean,
               created_at timestamptz, client_cap int, ai_enabled boolean, admin_features jsonb, admin_note text,
               brand_name text, coach_full_name text, contact_email text, clients int, signups int)
language sql stable security definer set search_path = public as $$
  select k.id, k.name, k.slug, k.custom_domain, k.is_owner, k.status, k.billing_status, k.trial_ends_at, k.current_period_end,
         k.past_due_since, k.cancel_at_period_end, k.created_at, k.client_cap, k.ai_enabled, k.admin_features, k.admin_note,
         k.brand_name, k.coach_full_name, k.contact_email,
         (select count(*)::int from public.profiles p where p.coach_id = k.id and p.role = 'client' and p.status in ('active', 'trial', 'self_guided', 'paused')),
         (select count(*)::int from public.profiles p where p.coach_id = k.id and p.role = 'client' and p.status in ('signing_up', 'pending'))
  from public.coaches k
  where public.is_platform_admin()
  order by k.is_owner desc, k.created_at;
$$;
revoke all on function public.admin_coaches() from public;
grant execute on function public.admin_coaches() to authenticated;

-- Live clients in my business, against the cap (for Add client).
create or replace function public.my_client_room() returns table (clients int, cap int)
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from public.profiles p where p.coach_id = k.id and p.role = 'client' and p.status in ('active', 'trial', 'self_guided', 'paused', 'pending')),
         case when k.is_owner then 100000 else k.client_cap end
  from public.coaches k where k.id = public.my_coach_id() and public.is_coach_of(k.id);
$$;
revoke all on function public.my_client_room() from public;
grant execute on function public.my_client_room() to authenticated;

-- Announcements on every coach's dashboard.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 1 and 500),
  link text check (link is null or link ~ '^(https://|/)'),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "announcements: coaches read live ones" on public.announcements;
create policy "announcements: coaches read live ones" on public.announcements for select
  using ((public.is_coach_of(public.my_coach_id()) and starts_at <= now() and (ends_at is null or ends_at > now())) or public.is_platform_admin());
drop policy if exists "announcements: admin writes" on public.announcements;
create policy "announcements: admin writes" on public.announcements for all
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, insert, update, delete on public.announcements to authenticated;

-- Every admin action. Written by the server with the service key; only the admin reads it.
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid not null,
  coach_id uuid references public.coaches (id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists admin_audit_at on public.admin_audit (at desc);
alter table public.admin_audit enable row level security;
drop policy if exists "admin audit: admin reads" on public.admin_audit;
create policy "admin audit: admin reads" on public.admin_audit for select using (public.is_platform_admin());
grant select on public.admin_audit to authenticated;

commit;
