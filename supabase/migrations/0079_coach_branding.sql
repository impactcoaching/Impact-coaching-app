-- 0079: each coach business sets its own branding, and the app finds the coach from the web address.
--
-- - Branding columns on public.coaches (blank = the app's defaults, so Adam's app looks the same).
-- - public.coach_brand(slug, domain): the public branding for a web address. Anyone can call it
--   (the sign-in page needs it before anyone is signed in). Branding only: no client data.
-- - A coach can change their own branding; only the platform admin changes slug, domain, owner or status.
-- - "brand" file bucket for logos and app icons (public, like any website's logo).
--
-- Run after 0078, on BOTH databases. Safe to run more than once.

begin;

alter table public.coaches add column if not exists custom_domain text;
alter table public.coaches add column if not exists brand_name text check (brand_name is null or char_length(brand_name) between 1 and 60);
alter table public.coaches add column if not exists brand_short text check (brand_short is null or char_length(brand_short) between 1 and 20);
alter table public.coaches add column if not exists wordmark text check (wordmark is null or char_length(wordmark) between 1 and 16);
alter table public.coaches add column if not exists accent text check (accent is null or accent ~ '^#[0-9a-f]{6}$');
alter table public.coaches add column if not exists coach_first_name text check (coach_first_name is null or char_length(coach_first_name) between 1 and 40);
alter table public.coaches add column if not exists coach_full_name text check (coach_full_name is null or char_length(coach_full_name) between 1 and 80);
alter table public.coaches add column if not exists pronoun text check (pronoun is null or pronoun in ('he', 'she'));
alter table public.coaches add column if not exists contact_email text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');
alter table public.coaches add column if not exists currency text check (currency is null or currency in ('gbp', 'nzd', 'aud', 'usd', 'eur', 'cad'));
alter table public.coaches add column if not exists country text check (country is null or char_length(country) between 2 and 60);
alter table public.coaches add column if not exists logo_url text check (logo_url is null or logo_url ~ '^(https://|/)');
alter table public.coaches add column if not exists icon_dir text check (icon_dir is null or icon_dir ~ '^(https://|/)');
alter table public.coaches add column if not exists updated_at timestamptz not null default now();
create unique index if not exists coaches_custom_domain on public.coaches (lower(custom_domain)) where custom_domain is not null;

-- Branding for a web address: the coach whose own domain or slug it is, otherwise the platform owner.
create or replace function public.coach_brand(p_slug text default null, p_domain text default null)
returns table (id uuid, is_owner boolean, slug text, custom_domain text, brand_name text, brand_short text, wordmark text,
               accent text, coach_first_name text, coach_full_name text, pronoun text, contact_email text,
               currency text, country text, logo_url text, icon_dir text)
language sql stable security definer set search_path = public as $$
  select c.id, c.is_owner, c.slug, c.custom_domain, c.brand_name, c.brand_short, c.wordmark, c.accent,
         c.coach_first_name, c.coach_full_name, c.pronoun, c.contact_email, c.currency, c.country, c.logo_url, c.icon_dir
  from public.coaches c
  where (p_domain is not null and lower(c.custom_domain) = lower(p_domain))
     or (p_slug is not null and c.slug = lower(p_slug))
     or c.is_owner
  order by coalesce(lower(c.custom_domain) = lower(p_domain), false) desc,
           coalesce(c.slug = lower(p_slug), false) desc
  limit 1;
$$;
revoke all on function public.coach_brand(text, text) from public;
grant execute on function public.coach_brand(text, text) to anon, authenticated;

-- A coach edits their own business's branding.
drop policy if exists "coaches: coach updates own branding" on public.coaches;
create policy "coaches: coach updates own branding" on public.coaches for update
  using (public.is_coach_of(id)) with check (public.is_coach_of(id));

create or replace function public.guard_coach_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_platform_admin()
     and (new.id <> old.id or new.is_owner <> old.is_owner or new.status <> old.status
          or new.slug is distinct from old.slug or new.custom_domain is distinct from old.custom_domain) then
    raise exception 'Only the platform admin can change that';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists coaches_guard on public.coaches;
create trigger coaches_guard before update on public.coaches for each row execute function public.guard_coach_update();

-- Logos and app icons, in a folder named after the business.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand', 'brand', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "brand files: coach uploads" on storage.objects;
create policy "brand files: coach uploads" on storage.objects for insert
  with check (bucket_id = 'brand' and (storage.foldername(name))[1] = public.my_coach_id()::text and public.is_coach_of(public.my_coach_id()));
drop policy if exists "brand files: coach replaces" on storage.objects;
create policy "brand files: coach replaces" on storage.objects for update
  using (bucket_id = 'brand' and (storage.foldername(name))[1] = public.my_coach_id()::text and public.is_coach_of(public.my_coach_id()));
drop policy if exists "brand files: coach deletes" on storage.objects;
create policy "brand files: coach deletes" on storage.objects for delete
  using (bucket_id = 'brand' and (storage.foldername(name))[1] = public.my_coach_id()::text and public.is_coach_of(public.my_coach_id()));

commit;
