-- 0083: coaches can pay monthly or yearly (shared multi-coach app).
--
-- - coaches.billing_interval: 'month' or 'year', copied from their Stripe subscription. Only the app (from Stripe)
--   or the platform admin changes it.
--
-- Run after 0082, on BOTH databases. Safe to run more than once. The app works before it's run (everyone reads as monthly).

alter table public.coaches add column if not exists billing_interval text check (billing_interval is null or billing_interval in ('month', 'year'));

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
          or new.admin_note is distinct from old.admin_note
          or new.billing_interval is distinct from old.billing_interval) then
    raise exception 'Only the platform admin can change that';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- The admin screen counts a yearly coach as a twelfth of the year each month.
drop function if exists public.admin_coaches();
create or replace function public.admin_coaches()
returns table (id uuid, name text, slug text, custom_domain text, is_owner boolean, status text, billing_status text,
               trial_ends_at timestamptz, current_period_end timestamptz, past_due_since timestamptz, cancel_at_period_end boolean,
               created_at timestamptz, client_cap int, ai_enabled boolean, admin_features jsonb, admin_note text,
               brand_name text, coach_full_name text, contact_email text, clients int, signups int, billing_interval text)
language sql stable security definer set search_path = public as $$
  select k.id, k.name, k.slug, k.custom_domain, k.is_owner, k.status, k.billing_status, k.trial_ends_at, k.current_period_end,
         k.past_due_since, k.cancel_at_period_end, k.created_at, k.client_cap, k.ai_enabled, k.admin_features, k.admin_note,
         k.brand_name, k.coach_full_name, k.contact_email,
         (select count(*)::int from public.profiles p where p.coach_id = k.id and p.role = 'client' and p.status in ('active', 'trial', 'self_guided', 'paused')),
         (select count(*)::int from public.profiles p where p.coach_id = k.id and p.role = 'client' and p.status in ('signing_up', 'pending')),
         k.billing_interval
  from public.coaches k
  where public.is_platform_admin()
  order by k.is_owner desc, k.created_at;
$$;
revoke all on function public.admin_coaches() from public;
grant execute on function public.admin_coaches() to authenticated;
