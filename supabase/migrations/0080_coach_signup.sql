-- 0080: coaches sign up themselves and pay for the app by card (Stripe), first month free.
--
-- - Billing columns on public.coaches, kept in step with Stripe by the app's webhook (server key only).
-- - Coach Agreement acceptance (which version, when) on the business.
-- - Coaches can't change their own billing or agreement columns; only the server and the platform admin can.
-- - public.coach_access_state(): "ok", "grace" or "locked" for the signed-in person's business. Read only by the app,
--   so the coach side and the client side can say what's going on.
--
-- Run after 0079, on BOTH databases. Safe to run more than once. Changes nothing for existing businesses:
-- the owner's business (Adam's, and ER's copy) is never billed or locked.

begin;

alter table public.coaches add column if not exists stripe_customer_id text;
alter table public.coaches add column if not exists stripe_subscription_id text;
alter table public.coaches add column if not exists billing_status text
  check (billing_status is null or billing_status in ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'unpaid', 'canceled', 'paused'));
alter table public.coaches add column if not exists trial_ends_at timestamptz;
alter table public.coaches add column if not exists current_period_end timestamptz;
alter table public.coaches add column if not exists cancel_at_period_end boolean not null default false;
alter table public.coaches add column if not exists past_due_since timestamptz;
alter table public.coaches add column if not exists trial_used boolean not null default false;
alter table public.coaches add column if not exists agreement_version text;
alter table public.coaches add column if not exists agreement_accepted_at timestamptz;
create unique index if not exists coaches_stripe_subscription on public.coaches (stripe_subscription_id) where stripe_subscription_id is not null;
create index if not exists coaches_stripe_customer on public.coaches (stripe_customer_id) where stripe_customer_id is not null;

-- Coaches edit their branding (0079) but never their web address, status, billing or agreement record.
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
          or new.agreement_accepted_at is distinct from old.agreement_accepted_at) then
    raise exception 'Only the platform admin can change that';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Can this business use the app? The owner always can. Others need a card on file: a free month or paid,
-- with 7 days' grace when a payment fails. Paused or cancelled businesses can look but not change anything.
create or replace function public.coach_access(c uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when c is null then 'ok'
    when k.id is null then 'ok'
    when k.is_owner then 'ok'
    when k.status in ('paused', 'cancelled') then 'locked'
    when k.billing_status in ('trialing', 'active') then 'ok'
    when k.billing_status in ('past_due', 'unpaid') and coalesce(k.past_due_since, now()) > now() - interval '7 days' then 'grace'
    else 'locked'
  end
  from (select c as want) w left join public.coaches k on k.id = w.want;
$$;
create or replace function public.coach_access_state() returns text
language sql stable security definer set search_path = public as $$
  select public.coach_access(public.my_coach_id());
$$;
revoke all on function public.coach_access(uuid) from public;
revoke all on function public.coach_access_state() from public;
grant execute on function public.coach_access_state() to authenticated;

-- Only a business's own coaches (and the platform admin) read its row now it holds billing details.
-- Clients get their coach's branding through public.coach_brand() (0079), as before.
drop policy if exists "coaches: own or admin reads" on public.coaches;
create policy "coaches: own or admin reads" on public.coaches for select using (public.is_coach_of(id) or public.is_platform_admin());

-- A coach signing up on the coach page isn't anyone's client: they stay outside every business until the
-- app makes their own (it then sets profiles.coach_id). Everyone else joins as before (0078).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := new.raw_user_meta_data ->> 'coach_id';
  biz uuid;
begin
  if coalesce(new.raw_user_meta_data ->> 'signup', '') <> 'coach' then
    if wanted ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into biz from public.coaches where id = wanted::uuid and status <> 'cancelled';
    end if;
    if biz is null then
      select id into biz from public.coaches where is_owner;
    end if;
  end if;
  insert into public.profiles (id, full_name, coach_id)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), biz);
  return new;
end;
$$;

commit;
