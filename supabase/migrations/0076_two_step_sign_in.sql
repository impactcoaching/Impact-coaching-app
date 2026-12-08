-- Two-step sign-in (authenticator app codes, Supabase Auth MFA).
--
-- 1. Coach powers in the database need the second step. public.is_coach() is what every row level
--    security policy uses to let the coach see everyone's rows. Once the coach has turned on two-step
--    sign-in, is_coach() is only true for a session that has entered a code (aal2). So a stolen password
--    on its own can't read client data, even by going round the app straight to the database.
--    A coach who hasn't turned it on yet is unaffected.
--
-- 2. Backup codes. Supabase doesn't (yet) give these, so we keep our own: 8 one-use codes, stored only as
--    SHA-256 hashes. Using one (with the account password) switches two-step sign-in off for that account,
--    so the person can sign in and set it up again on a new phone. Only these two functions change the
--    table; nobody can write to it directly.
--
-- Run after 0075, on BOTH databases (main app and coach-trial). Safe to run more than once.

create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'coach')
    and (
      coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
    );
$$;

create table if not exists public.mfa_backup_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hashes text[] not null default '{}',
  failed_attempts int not null default 0,
  last_failed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.mfa_backup_codes enable row level security;

-- Read own (to show how many are left); the coach can see the row exists for a client. Hashes only.
drop policy if exists "mfa_backup_codes: read own or coach" on public.mfa_backup_codes;
create policy "mfa_backup_codes: read own or coach" on public.mfa_backup_codes for select
  using (user_id = auth.uid() or public.is_coach());

revoke insert, update, delete on public.mfa_backup_codes from anon, authenticated;
grant select on public.mfa_backup_codes to authenticated;

-- Save a fresh set of backup codes (hashes). Only from a session that has just passed the second step,
-- so someone with only the password can't plant their own codes.
create or replace function public.mfa_set_backup_codes(hashes text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then raise exception 'Enter a code from your authenticator app first'; end if;
  if hashes is null or array_length(hashes, 1) is null or array_length(hashes, 1) > 20 then raise exception 'Bad codes'; end if;
  insert into public.mfa_backup_codes (user_id, code_hashes, failed_attempts, last_failed_at, created_at)
  values (auth.uid(), hashes, 0, null, now())
  on conflict (user_id) do update set code_hashes = excluded.code_hashes, failed_attempts = 0, last_failed_at = null, created_at = now();
end;
$$;

-- Clear backup codes (when two-step sign-in is turned off). Needs the second step too.
create or replace function public.mfa_clear_backup_codes() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then raise exception 'Enter a code from your authenticator app first'; end if;
  delete from public.mfa_backup_codes where user_id = auth.uid();
end;
$$;

-- Use a backup code: signed in with the password (aal1) but no authenticator. A right code removes the
-- account's authenticators and its backup codes, so the app asks them to set two-step sign-in up again.
-- 5 wrong tries locks this for an hour. Returns 'ok', 'wrong' or 'locked'.
create or replace function public.mfa_use_backup_code(code_hash text) returns text
language plpgsql security definer set search_path = public as $$
declare
  r public.mfa_backup_codes;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into r from public.mfa_backup_codes where user_id = auth.uid() for update;
  if not found then return 'wrong'; end if;
  if r.failed_attempts >= 5 and r.last_failed_at > now() - interval '1 hour' then return 'locked'; end if;
  if code_hash is null or not (code_hash = any (r.code_hashes)) then
    update public.mfa_backup_codes
       set failed_attempts = case when last_failed_at > now() - interval '1 hour' then failed_attempts + 1 else 1 end,
           last_failed_at = now()
     where user_id = auth.uid();
    return 'wrong';
  end if;
  delete from auth.mfa_factors where user_id = auth.uid();
  delete from public.mfa_backup_codes where user_id = auth.uid();
  return 'ok';
end;
$$;

revoke all on function public.mfa_set_backup_codes(text[]) from public, anon;
revoke all on function public.mfa_clear_backup_codes() from public, anon;
revoke all on function public.mfa_use_backup_code(text) from public, anon;
grant execute on function public.mfa_set_backup_codes(text[]) to authenticated;
grant execute on function public.mfa_clear_backup_codes() to authenticated;
grant execute on function public.mfa_use_backup_code(text) to authenticated;
