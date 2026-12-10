-- Fixed-term packages (e.g. the New Year 10-week shred): one payment for a set number of weeks, a start date,
-- a limited number of spots and a public join page (/offer/<slug>, or /shred). Builds on 0068 (coaching payments).
-- Safe to run more than once. Run on BOTH databases (Adam's app and the coach-trial copy).
-- Works before or after 0078 (coach businesses): if 0078 has run, the end of this file applies its per-coach rules.

-- ---------- packages: ongoing (monthly) or fixed term ----------
alter table public.packages add column if not exists kind text not null default 'ongoing';
alter table public.packages drop constraint if exists packages_kind_check;
alter table public.packages add constraint packages_kind_check check (kind in ('ongoing', 'fixed'));
alter table public.packages alter column monthly_amount drop not null;
alter table public.packages add column if not exists fixed_amount int check (fixed_amount is null or fixed_amount between 100 and 100000000);
alter table public.packages add column if not exists weeks int check (weeks is null or weeks between 1 and 52);
alter table public.packages add column if not exists starts_on date;
alter table public.packages add column if not exists opens_on date;
alter table public.packages add column if not exists closes_on date;
alter table public.packages add column if not exists spots int check (spots is null or spots between 1 and 500);
alter table public.packages add column if not exists slug text check (slug is null or slug ~ '^[a-z0-9][a-z0-9-]{1,39}$');
alter table public.packages add column if not exists prize_consent boolean not null default false;
alter table public.packages add column if not exists carry_on_week int check (carry_on_week is null or carry_on_week between 1 and 52);
create unique index if not exists packages_slug on public.packages (slug) where slug is not null;
alter table public.packages drop constraint if exists packages_kind_fields;
alter table public.packages add constraint packages_kind_fields check (
  (kind = 'ongoing' and monthly_amount is not null)
  or (kind = 'fixed' and fixed_amount is not null and weeks is not null and starts_on is not null)
);

-- When a fixed-term package was paid (Stripe checkout session), so the same payment is never counted twice.
alter table public.client_billing add column if not exists fixed_session text;

-- The prize photo tick on the join page.
alter table public.consents drop constraint if exists consents_kind_check;
alter table public.consents add constraint consents_kind_check
  check (kind in ('privacy_policy', 'health_data', 'progress_photos', 'marketing_photos', 'cycle_data', 'marketing_contact', 'self_guided_terms', 'coaching_terms', 'prize_photos'));

-- ---------- spots taken: paid, or claimed in the last 2 days and not yet paid ----------
create or replace function public.offer_taken(pkg uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.client_billing b
  where b.package_id = pkg and (b.paid_until is not null or (b.pay_by is not null and b.pay_by >= current_date));
$$;
revoke all on function public.offer_taken(uuid) from public;

-- ---------- the public join page: what's on offer and how many spots are left ----------
create or replace function public.offer_info(p_slug text)
returns table (id uuid, name text, description text, currency text, fixed_amount int, weeks int, starts_on date,
               opens_on date, closes_on date, spots int, spots_left int, prize_consent boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.description, p.currency, p.fixed_amount, p.weeks, p.starts_on, p.opens_on, p.closes_on, p.spots,
         case when p.spots is null then null else greatest(0, p.spots - public.offer_taken(p.id)) end,
         p.prize_consent
  from public.packages p
  where p.slug = lower(p_slug) and p.kind = 'fixed' and p.active;
$$;
revoke all on function public.offer_info(text) from public;
grant execute on function public.offer_info(text) to anon, authenticated;

-- ---------- a new client claims a spot (after sign-up): holds it for 2 days while they pay ----------
-- Returns 'claimed', 'already', 'full', 'closed' or 'none'.
create or replace function public.claim_offer(p_slug text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  p public.packages;
  b public.client_billing;
begin
  if auth.uid() is null then return 'none'; end if;
  select * into p from public.packages where slug = lower(p_slug) and kind = 'fixed' and active;
  if not found then return 'none'; end if;
  select * into b from public.client_billing where client_id = auth.uid();
  if found and b.package_id = p.id then return 'already'; end if;
  -- Someone already set up by the coach on another package keeps it: the coach moves them.
  if found and b.package_id is not null then return 'already'; end if;
  -- With coach businesses (0078), only your own coach's packages. to_jsonb reads coach_id without needing the column.
  if (to_jsonb(p) ->> 'coach_id') is distinct from (select to_jsonb(pr) ->> 'coach_id' from public.profiles pr where pr.id = auth.uid()) then
    return 'none';
  end if;
  if (p.opens_on is not null and current_date < p.opens_on) or (p.closes_on is not null and current_date > p.closes_on) then return 'closed'; end if;
  -- One claim at a time per package, so two people can't take the last spot together.
  perform pg_advisory_xact_lock(hashtext(p.id::text));
  if p.spots is not null and public.offer_taken(p.id) >= p.spots then return 'full'; end if;
  insert into public.client_billing (client_id, package_id, method, pay_by)
  values (auth.uid(), p.id, 'card', current_date + 2)
  on conflict (client_id) do update set package_id = excluded.package_id, method = 'card', pay_by = excluded.pay_by, paid_until = null;
  insert into public.billing_events (client_id, what) values (auth.uid(), 'Claimed a spot: ' || p.name);
  return 'claimed';
end $$;
revoke all on function public.claim_offer(text) from public;
grant execute on function public.claim_offer(text) to authenticated;

-- ---------- payment_blocked() from 0068, plus fixed-term packages ----------
-- Fixed term: open until paid_until (the end of the block), then 7 days' grace to carry on. Not paid yet: open
-- until pay_by. A carry-on subscription (trialing until the block ends, then monthly) counts as paid.
create or replace function public.payment_blocked(uid uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  b public.client_billing;
  s public.subscriptions;
  fixed boolean := false;
  blocked boolean := false;
begin
  if uid is distinct from auth.uid() and not public.is_coach() then return false; end if;
  select * into b from public.client_billing where client_id = uid;
  if not found or b.method = 'none' then return false; end if;
  if b.paused then return true; end if;
  select (kind = 'fixed') into fixed from public.packages where id = b.package_id;
  if b.method = 'bank' then
    blocked := b.paid_until is not null and b.paid_until + 7 < current_date;
  else
    select * into s from public.subscriptions where client_id = uid and package_id is not null;
    if found and s.status in ('active', 'trialing') then
      blocked := false;
    elsif coalesce(fixed, false) then
      if b.paid_until is not null then blocked := b.paid_until + 7 < current_date;
      else blocked := b.pay_by is not null and b.pay_by < current_date;
      end if;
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

-- A client on a fixed-term package can read the packages they can carry on to (ongoing, offered to new clients).
-- The check is a security definer function so the policy doesn't read packages from inside itself.
create or replace function public.on_fixed_term() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.client_billing b join public.packages f on f.id = b.package_id
                 where b.client_id = auth.uid() and f.kind = 'fixed');
$$;
revoke all on function public.on_fixed_term() from public;
grant execute on function public.on_fixed_term() to authenticated;
drop policy if exists "packages: client reads carry-on" on public.packages;
create policy "packages: client reads carry-on" on public.packages for select
  using (kind = 'ongoing' and active and public.on_fixed_term());

-- ---------- after 0078 (coach businesses): per-coach rules ----------
-- 0078 patches these itself when 0077 ran first. When 0077 runs after it, do the same here.
do $$
declare
  def text;
begin
  if to_regprocedure('public.is_my_client(uuid)') is null or to_regprocedure('public.my_coach_id()') is null then return; end if;
  def := pg_get_functiondef('public.payment_blocked(uuid)'::regprocedure);
  if def ~ 'public\.is_coach\(\)' then
    execute regexp_replace(def, 'public\.is_coach\(\)', 'public.is_my_client(uid)', 'g');
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'packages' and column_name = 'coach_id') then
    execute 'alter policy "packages: client reads carry-on" on public.packages
               using (kind = ''ongoing'' and active and coach_id = public.my_coach_id() and public.on_fixed_term())';
  end if;
end $$;
