-- 0068: coaching packages paid by card in the app, and a pause when payment stops (Adam, 3 Dec 2026 NZ).
--   * packages: what the coach sells (e.g. Lifestyle £150 a month, or 3 months upfront for £405).
--     The app makes the matching Stripe product and prices itself, the first time a client pays.
--   * client_billing: which package a coached client is on and how they pay (card in the app, bank transfer,
--     or not managed in the app). Plus the coach's overrides: more time until a date, or paused now.
--     A client with no row here (or "not in the app") is never paused, so nothing changes for anyone
--     until the coach sets them up.
--   * billing_events: a short history of what the coach changed, for the coach only.
--   * subscriptions (from 0039) also holds coaching subscriptions now: package_id and choice say which.
--   * payment_blocked(): true when a coached client's payment has failed for more than 7 days, their paid time
--     has run out, or the coach paused them. can_add() now says no for them too, so nothing new can be saved.
--     The app shows them Home with a "payment didn't go through" message, a way to pay, and Help.
-- Needs 0039. Run after 0067, on BOTH databases (main app and coach-trial). Safe to run more than once.

-- ---------- packages ----------
create table if not exists public.packages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  description text check (description is null or char_length(description) <= 500),
  currency text not null default 'gbp' check (currency in ('gbp', 'nzd', 'aud', 'usd', 'eur', 'cad')),
  monthly_amount int not null check (monthly_amount between 100 and 10000000),        -- in pence (or cents)
  upfront_months int check (upfront_months is null or upfront_months in (3, 6, 12)),  -- the "pay upfront" option, if offered
  upfront_amount int check (upfront_amount is null or upfront_amount between 100 and 100000000),
  active boolean not null default true,                                                -- off: can't be given to new clients
  sort int not null default 0,
  -- Filled in by the app the first time someone pays; a new price is made if the amount changes.
  stripe_product_id text,
  stripe_price_monthly text,
  stripe_price_monthly_key text,
  stripe_price_upfront text,
  stripe_price_upfront_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint packages_upfront_pair check ((upfront_months is null) = (upfront_amount is null))
);
drop trigger if exists packages_touch on public.packages;
create trigger packages_touch before update on public.packages for each row execute function public.touch_updated_at();

-- ---------- each coached client's payment set-up ----------
create table if not exists public.client_billing (
  client_id uuid primary key references public.profiles (id) on delete cascade,
  package_id uuid references public.packages (id) on delete set null,
  method text not null default 'card' check (method in ('card', 'bank', 'none')),
  pay_by date,              -- card: a new client has until this date to make the first payment
  paid_until date,          -- bank transfer: paid up to this date (the coach keeps it up to date)
  keep_access_until date,   -- the coach's "give more time": never paused before this date
  paused boolean not null default false, -- the coach's "pause now"
  updated_at timestamptz not null default now()
);
drop trigger if exists client_billing_touch on public.client_billing;
create trigger client_billing_touch before update on public.client_billing for each row execute function public.touch_updated_at();

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  what text not null check (char_length(what) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists billing_events_client on public.billing_events (client_id, created_at desc);

-- ---------- coaching subscriptions live in subscriptions too ----------
alter table public.subscriptions add column if not exists package_id uuid references public.packages (id) on delete set null;
alter table public.subscriptions add column if not exists choice text check (choice is null or choice in ('monthly', 'upfront'));

-- The "start now" tick for coaching paid by card.
alter table public.consents drop constraint if exists consents_kind_check;
alter table public.consents add constraint consents_kind_check
  check (kind in ('privacy_policy', 'health_data', 'progress_photos', 'marketing_photos', 'cycle_data', 'marketing_contact', 'self_guided_terms', 'coaching_terms'));

-- ---------- row level security ----------
alter table public.packages enable row level security;
alter table public.client_billing enable row level security;
alter table public.billing_events enable row level security;

drop policy if exists "packages: coach all" on public.packages;
create policy "packages: coach all" on public.packages for all using (public.is_coach()) with check (public.is_coach());
drop policy if exists "packages: client reads own" on public.packages;
create policy "packages: client reads own" on public.packages for select
  using (exists (select 1 from public.client_billing b where b.client_id = auth.uid() and b.package_id = packages.id)
         or exists (select 1 from public.subscriptions s where s.client_id = auth.uid() and s.package_id = packages.id));

drop policy if exists "client billing: read own or coach" on public.client_billing;
create policy "client billing: read own or coach" on public.client_billing for select using (client_id = auth.uid() or public.is_coach());
drop policy if exists "client billing: coach writes" on public.client_billing;
create policy "client billing: coach writes" on public.client_billing for all using (public.is_coach()) with check (public.is_coach());

drop policy if exists "billing events: coach" on public.billing_events;
create policy "billing events: coach" on public.billing_events for all using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.packages, public.client_billing, public.billing_events to authenticated;

-- ---------- is this coached client paused for payment? ----------
-- The same rules as paymentState() in src/lib/payments.ts. 7 days' grace after a failed payment or the end of paid time.
create or replace function public.payment_blocked(uid uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  b public.client_billing;
  s public.subscriptions;
  blocked boolean := false;
begin
  -- Only about yourself (or anyone, for the coach).
  if uid is distinct from auth.uid() and not public.is_coach() then return false; end if;
  select * into b from public.client_billing where client_id = uid;
  if not found or b.method = 'none' then return false; end if;
  if b.paused then return true; end if;
  if b.method = 'bank' then
    blocked := b.paid_until is not null and b.paid_until + 7 < current_date;
  else
    select * into s from public.subscriptions where client_id = uid and package_id is not null;
    if found and s.status in ('active', 'trialing') then
      blocked := false;
    elsif found and s.status in ('past_due', 'unpaid') then
      blocked := s.past_due_since is not null and s.past_due_since < now() - interval '7 days';
    elsif found and s.status in ('canceled', 'incomplete_expired', 'paused') and s.stripe_subscription_id is not null then
      blocked := coalesce(s.current_period_end, now()) < now() - interval '7 days';
    else
      blocked := b.pay_by is not null and b.pay_by < current_date;
    end if;
  end if;
  if blocked and b.keep_access_until is not null and b.keep_access_until >= current_date then
    blocked := false;
  end if;
  return blocked;
end $$;
revoke all on function public.payment_blocked(uuid) from public;
grant execute on function public.payment_blocked(uuid) to authenticated;

-- can_add() from 0039, plus: a coached client paused for payment can't add anything new either.
create or replace function public.can_add() returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (
        (p.status::text = 'trial' and p.trial_ends_at is not null and p.trial_ends_at < now())
        or (p.status::text = 'self_guided' and not exists (
          select 1 from public.subscriptions s
          where s.client_id = p.id
            and (s.status in ('trialing', 'active')
                 or (s.status in ('past_due', 'unpaid') and s.past_due_since > now() - interval '7 days'))
        ))
        or (p.role = 'client' and p.status::text not in ('trial', 'self_guided') and public.payment_blocked(p.id))
      )
  );
$$;
grant execute on function public.can_add() to authenticated;
