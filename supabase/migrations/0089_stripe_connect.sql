-- 0089: Stripe Connect. Each coach business connects its own Stripe account, so its clients' card payments
-- (packages, 0068) go straight to that coach. The platform owner's business keeps using the platform's own
-- Stripe account, exactly as before. Main database only. Needs 0068 and 0078. Safe to run more than once.
--   * coach_stripe: the coach's connected Stripe account. The coach reads their own row; only the server
--     (service key) writes it, after Stripe confirms the connection. Nobody can type in someone else's account.
--   * packages.stripe_account: which Stripe account the package's product and prices were made in, so a coach
--     who connects a different account gets fresh ones.
--   * subscriptions.stripe_account: which Stripe account a client's subscription lives in (null = platform's).

create table if not exists public.coach_stripe (
  coach_id uuid primary key references public.coaches(id) on delete cascade default public.default_coach_id(),
  account_id text not null unique check (account_id ~ '^acct_[A-Za-z0-9]+$'),
  business_name text,
  charges_enabled boolean not null default false,
  details_submitted boolean not null default false,
  livemode boolean not null default true,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists coach_stripe_touch on public.coach_stripe;
create trigger coach_stripe_touch before update on public.coach_stripe for each row execute function public.touch_updated_at();

alter table public.coach_stripe enable row level security;
drop policy if exists "coach stripe: own coach reads" on public.coach_stripe;
create policy "coach stripe: own coach reads" on public.coach_stripe for select
  using (public.is_coach_of(coach_id) or public.is_platform_admin());
-- No insert/update/delete rules: only the server writes, after Stripe says who connected.
grant select on public.coach_stripe to authenticated;
grant select, insert, update, delete on public.coach_stripe to service_role;

alter table public.packages add column if not exists stripe_account text;
alter table public.subscriptions add column if not exists stripe_account text;

notify pgrst, 'reload schema';
