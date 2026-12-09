-- 0078: every client belongs to a coach business, and a coach only ever sees their own clients.
--
-- Step 1 of the shared multi-coach app. Until now every rule said "any coach sees everything"
-- (public.is_coach()). After this, every coach check is tied to the coach's own business:
--
--   public.coaches            one row per coach business. Its id is the head coach's user id.
--   profiles.coach_id         which business a person belongs to (clients AND coaches).
--   public.my_coach_id()      the signed-in person's business.
--   public.my_client_ids()    everyone in my business, but only when I'm a coach (else empty).
--   public.is_my_client(id)   one person, same test.
--   public.is_coach_of(c)     I'm a coach in business c.
--   public.is_platform_admin()  I'm a coach in the platform owner's business (Adam). Only this
--                             can change the shared exercise library, foods and help articles.
--
-- Nothing changes for anyone today: every existing coach and client is put in ONE business,
-- headed by the first coach account. So Adam's app works exactly as before, and so does the
-- coach-trial copy (it becomes its own one-business database).
--
-- Run after 0076 (and 0077 if you have it), on BOTH databases. Safe to run more than once.
-- At the end it checks that no rule anywhere still says "any coach", and stops with an error if one does.

begin;

-- 1. Coach businesses ---------------------------------------------------------

create table if not exists public.coaches (
  id uuid primary key references auth.users (id) on delete restrict,
  name text not null default '',
  slug text unique check (slug is null or slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  is_owner boolean not null default false,
  status text not null default 'active' check (status in ('trial', 'active', 'past_due', 'paused', 'cancelled')),
  created_at timestamptz not null default now()
);
create unique index if not exists coaches_one_owner on public.coaches (is_owner) where is_owner;
alter table public.coaches enable row level security;

alter table public.profiles add column if not exists coach_id uuid references public.coaches (id) on delete restrict;
create index if not exists profiles_coach_id on public.profiles (coach_id);

-- The first coach account heads the business; every coach and client joins it.
do $$
declare
  head uuid;
begin
  select id into head from public.profiles where role = 'coach' order by created_at, id limit 1;
  if head is null then
    raise notice 'No coach account yet. The business is set up by itself when the first account is made a coach.';
    return;
  end if;
  insert into public.coaches (id, name, is_owner)
  values (head, coalesce((select nullif(full_name, '') from public.profiles where id = head), 'Coach'),
          not exists (select 1 from public.coaches where is_owner))
  on conflict (id) do nothing;
  update public.profiles set coach_id = head where coach_id is null;
end $$;

-- 2. Helpers --------------------------------------------------------------------

create or replace function public.my_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coach_id from public.profiles where id = auth.uid();
$$;

create or replace function public.is_coach_of(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select c is not null and public.is_coach() and c = public.my_coach_id();
$$;

create or replace function public.my_client_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p.id), '{}')
  from public.profiles p
  where public.is_coach() and p.coach_id = public.my_coach_id();
$$;

create or replace function public.my_client_folders() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id::text), '{}') from unnest(public.my_client_ids()) as id;
$$;

create or replace function public.is_my_client(person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select person is not null and public.is_coach()
     and exists (select 1 from public.profiles p where p.id = person and p.coach_id = public.my_coach_id());
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_coach() and exists (select 1 from public.coaches c where c.id = public.my_coach_id() and c.is_owner);
$$;

-- Default business for a new coach-owned row: the signed-in person's, or (for SQL run in the
-- Supabase editor and server jobs, where nobody is signed in) the platform owner's.
create or replace function public.default_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_coach_id(), (select id from public.coaches where is_owner));
$$;

-- Library rows a coach adds (exercises, foods): the platform owner's go in the shared library (null),
-- any other coach's stay private to their business.
create or replace function public.library_coach_default() returns uuid
language sql stable security definer set search_path = public as $$
  select case when public.is_coach() and not public.is_platform_admin() then public.my_coach_id() end;
$$;

-- May I (a coach) change this library row? Shared rows: platform admin only. A business's rows:
-- that business. A client's own row (owner_id): that client's coach.
create or replace function public.coach_can_edit_library(row_coach uuid, row_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_coach() and (
    (row_owner is null and row_coach is null and public.is_platform_admin())
    or (row_owner is null and row_coach = public.my_coach_id())
    or (row_owner is not null and public.is_my_client(row_owner))
  );
$$;

grant execute on function public.my_coach_id(), public.default_coach_id(), public.is_coach_of(uuid), public.my_client_ids(), public.my_client_folders(),
  public.is_my_client(uuid), public.is_platform_admin(), public.library_coach_default(), public.coach_can_edit_library(uuid, uuid)
  to authenticated;

-- Coach businesses: you see your own; the platform admin sees all. Only the admin adds or changes them for now.
drop policy if exists "coaches: own or admin reads" on public.coaches;
create policy "coaches: own or admin reads" on public.coaches for select using (id = public.my_coach_id() or public.is_platform_admin());
drop policy if exists "coaches: admin writes" on public.coaches;
create policy "coaches: admin writes" on public.coaches for all using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, insert, update on public.coaches to authenticated;

-- 3. New people join a business ------------------------------------------------
-- A coach's "Add client" passes their business in coach_id. Anyone else (sign-up page) joins the
-- platform owner's business until each coach has their own sign-up link (step 2).

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := new.raw_user_meta_data ->> 'coach_id';
  biz uuid;
begin
  if wanted ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select id into biz from public.coaches where id = wanted::uuid and status <> 'cancelled';
  end if;
  if biz is null then
    select id into biz from public.coaches where is_owner;
  end if;
  insert into public.profiles (id, full_name, coach_id)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), biz);
  return new;
end;
$$;

-- Nobody but the platform admin (or the server) moves a person to another business.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.coach_id is distinct from old.coach_id and not public.is_platform_admin() then
    raise exception 'Not allowed';
  end if;
  if auth.uid() is not null and not public.is_coach()
     and coalesce(current_setting('impact.trial_start', true), '') <> 'on'
     and (new.role <> old.role
          or (new.status <> old.status and not (old.status = 'signing_up' and new.status = 'pending'))
          or new.trial_started_at is distinct from old.trial_started_at
          or new.trial_ends_at is distinct from old.trial_ends_at) then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;

-- 4. Coach-owned tables get their business -----------------------------------

do $$
declare
  t text;
  head uuid := (select id from public.coaches where is_owner);
begin
  foreach t in array array['templates', 'packages', 'support_saved_replies', 'vault_folders', 'recipes', 'chat_groups', 'coach_settings'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I add column if not exists coach_id uuid references public.coaches (id) on delete cascade', t);
      execute format('alter table public.%I alter column coach_id set default public.default_coach_id()', t);
      if head is not null then
        execute format('update public.%I set coach_id = %L where coach_id is null', t, head);
      end if;
      execute format('create index if not exists %I on public.%I (coach_id)', t || '_coach_id', t);
    end if;
  end loop;
  -- Shared library tables: null = everyone's, a business id = that business only.
  foreach t in array array['exercises', 'foods'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I add column if not exists coach_id uuid references public.coaches (id) on delete cascade', t);
      execute format('alter table public.%I alter column coach_id set default public.library_coach_default()', t);
      execute format('create index if not exists %I on public.%I (coach_id)', t || '_coach_id', t);
    end if;
  end loop;
end $$;

-- coach_settings was one row for the whole app; now one row per business.
do $$
begin
  if to_regclass('public.coach_settings') is not null then
    alter table public.coach_settings drop constraint if exists coach_settings_pkey;
    delete from public.coach_settings where coach_id is null;
    alter table public.coach_settings alter column coach_id set not null;
    if not exists (select 1 from pg_constraint where conname = 'coach_settings_coach_pkey') then
      alter table public.coach_settings add constraint coach_settings_coach_pkey primary key (coach_id);
    end if;
  end if;
end $$;

-- Ownership helpers for tables that hang off a coach-owned parent.
create or replace function public.owns_vault_folder(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vault_folders f where f.id::text = folder and public.is_coach_of(f.coach_id));
$$;
create or replace function public.owns_recipe(rid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.recipes r where r.id::text = rid and public.is_coach_of(r.coach_id));
$$;
create or replace function public.owns_group(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_groups cg where cg.id::text = g and public.is_coach_of(cg.coach_id));
$$;
grant execute on function public.owns_vault_folder(text), public.owns_recipe(text), public.owns_group(text) to authenticated;

-- 5. Rewrite every "any coach" rule ---------------------------------------------
-- Tables keyed by a person: is_coach() becomes "that person is in my business".
-- Coach-owned tables: is_coach() becomes "this row is my business's".

do $$
declare
  r record;
  target text;
  q text;
  c text;
  col text;
  special constant text[] := array['profiles', 'mfa_backup_codes', 'support_messages', 'coach_tasks', 'exercises', 'foods',
    'food_catalogue', 'help_articles', 'vault_items', 'recipe_items', 'group_messages'];
begin
  for r in
    select p.schemaname, p.tablename, p.policyname, p.qual, p.with_check
    from pg_policies p
    where p.schemaname = 'public'
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ 'is_coach\(\)'
  loop
    target := null;
    if r.tablename = any (special) then
      col := case r.tablename when 'profiles' then 'id' when 'mfa_backup_codes' then 'user_id' else null end;
      if col is not null then
        target := format('(%I = ANY ((SELECT public.my_client_ids())::uuid[]))', col);
      end if;
    elsif exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.tablename and column_name = 'coach_id') then
      target := 'public.is_coach_of(coach_id)';
    elsif exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.tablename and column_name = 'client_id') then
      target := '(client_id = ANY ((SELECT public.my_client_ids())::uuid[]))';
    end if;
    continue when target is null;  -- handled by hand below
    q := regexp_replace(r.qual, '(public\.)?is_coach\(\)', target, 'g');
    c := regexp_replace(r.with_check, '(public\.)?is_coach\(\)', target, 'g');
    execute format('alter policy %I on public.%I', r.policyname, r.tablename)
      || coalesce(' using (' || q || ')', '') || coalesce(' with check (' || c || ')', '');
  end loop;
end $$;

-- By hand: tables whose coach check needs more than one column.

-- Tasks: the task's coach (a user) is in my business, and so is its client if it has one.
drop policy if exists "coach_tasks: coach only" on public.coach_tasks;
create policy "coach_tasks: coach only" on public.coach_tasks for all
  using (public.is_my_client(coach_id) and (client_id is null or public.is_my_client(client_id)))
  with check (public.is_my_client(coach_id) and (client_id is null or public.is_my_client(client_id)));

-- Parents must be mine too, not just the client.
alter policy "chat_group_members: coach adds" on public.chat_group_members
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.owns_group(group_id::text));
alter policy "recipe shares: coach writes" on public.recipe_clients
  using (client_id = any ((select public.my_client_ids())::uuid[]) and public.owns_recipe(recipe_id::text))
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.owns_recipe(recipe_id::text));
alter policy "vault shares: coach writes" on public.vault_folder_clients
  using (client_id = any ((select public.my_client_ids())::uuid[]) and public.owns_vault_folder(folder_id::text))
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.owns_vault_folder(folder_id::text));

alter policy "vault items: coach writes" on public.vault_items
  using (public.owns_vault_folder(folder_id::text)) with check (public.owns_vault_folder(folder_id::text));
alter policy "recipe items: coach writes" on public.recipe_items
  using (public.owns_recipe(recipe_id::text)) with check (public.owns_recipe(recipe_id::text));
alter policy "group_messages: members read" on public.group_messages
  using (public.owns_group(group_id::text) or public.in_chat_group(group_id));
alter policy "group_messages: delete own or coach" on public.group_messages
  using (sender_id = auth.uid() or public.owns_group(group_id::text));

alter policy "support messages: read own or coach" on public.support_messages
  using (exists (select 1 from public.support_requests r where r.id = support_messages.request_id
                 and (r.client_id = auth.uid() or r.client_id = any ((select public.my_client_ids())::uuid[]))));
alter policy "support messages: add own or coach" on public.support_messages
  with check (sender_id = auth.uid() and exists (select 1 from public.support_requests r where r.id = support_messages.request_id
                 and (r.client_id = auth.uid() or r.client_id = any ((select public.my_client_ids())::uuid[]))));
alter policy "support messages: coach deletes" on public.support_messages
  using (exists (select 1 from public.support_requests r where r.id = support_messages.request_id
                 and r.client_id = any ((select public.my_client_ids())::uuid[])));

-- Feature switches: each person reads their own business's row.
alter policy "coach_settings: read" on public.coach_settings using (coach_id = public.my_coach_id());

-- Exercise library and foods: shared rows (no business, no owner), a business's own rows,
-- and a client's own rows (visible to them and their coach).
alter policy "exercises: library, own or coach reads" on public.exercises
  using ((owner_id is null and (coach_id is null or coach_id = public.my_coach_id()))
         or owner_id = auth.uid() or owner_id = any ((select public.my_client_ids())::uuid[]));
alter policy "exercises: coach writes" on public.exercises with check (public.coach_can_edit_library(coach_id, owner_id));
alter policy "exercises: coach updates" on public.exercises using (public.coach_can_edit_library(coach_id, owner_id));
alter policy "exercises: coach deletes" on public.exercises using (public.coach_can_edit_library(coach_id, owner_id));

alter policy "foods: shared, own or coach" on public.foods
  using ((owner_id is null and (coach_id is null or coach_id = public.my_coach_id()))
         or owner_id = auth.uid() or owner_id = any ((select public.my_client_ids())::uuid[]));
alter policy "foods: client adds own, coach adds any" on public.foods
  with check ((owner_id = auth.uid() and coach_id is null) or public.coach_can_edit_library(coach_id, owner_id));
alter policy "foods: owner or coach updates" on public.foods
  using (owner_id = auth.uid() or public.coach_can_edit_library(coach_id, owner_id));
alter policy "foods: owner or coach deletes" on public.foods
  using (owner_id = auth.uid() or public.coach_can_edit_library(coach_id, owner_id));

-- Shared for everyone, so only the platform admin changes them.
alter policy "food_catalogue: coach writes" on public.food_catalogue using (public.is_platform_admin()) with check (public.is_platform_admin());
alter policy "help articles: coach writes" on public.help_articles using (public.is_platform_admin()) with check (public.is_platform_admin());
alter policy "help articles: read published or coach" on public.help_articles using (published or public.is_platform_admin());

-- Fixed-term packages (0077, if run): a client only sees their own coach's carry-on packages.
-- Run 0077 BEFORE this file; if you run it again later, run this file again after it.
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'packages' and policyname = 'packages: client reads carry-on') then
    execute 'alter policy "packages: client reads carry-on" on public.packages
               using (kind = ''ongoing'' and active and coach_id = public.my_coach_id() and public.on_fixed_term())';
  end if;
end $$;

-- 6. Functions that act on one client: "any coach" becomes "that client's coach". --------

do $$
declare
  f record;
  def text;
  arg text;
begin
  for f in
    select p.oid, p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('coach_accept_coaching', 'coach_assign_trial', 'coach_fit_week', 'coach_set_train_days',
                        'coach_start_self_guided', 'coach_trim_programme', 'delete_client', 'payment_blocked')
  loop
    arg := case f.proname when 'delete_client' then 'target' when 'payment_blocked' then 'uid' else 'client' end;
    def := pg_get_functiondef(f.oid);
    if def ~ 'public\.is_coach\(\)' then
      execute regexp_replace(def, 'public\.is_coach\(\)', 'public.is_my_client(' || arg || ')', 'g');
    end if;
  end loop;
end $$;

-- Vault and recipes: a client only ever sees their own coach's.
create or replace function public.vault_can_see(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.owns_vault_folder(folder) or exists (
    select 1
    from public.vault_folders f
    join public.profiles p on p.id = auth.uid() and p.role = 'client'
    where f.id::text = folder
      and f.coach_id = p.coach_id
      and p.status not in ('signing_up', 'ended')
      and (
        f.share = 'everyone'
        or (f.share = 'coached' and p.status in ('active', 'paused'))
        or (f.share = 'chosen' and exists (select 1 from public.vault_folder_clients c where c.folder_id = f.id and c.client_id = p.id))
      )
  );
$$;

create or replace function public.recipe_can_see(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.owns_recipe(rid::text) or exists (
    select 1
    from public.recipes r
    join public.profiles p on p.id = auth.uid() and p.role = 'client'
    where r.id = rid
      and r.coach_id = p.coach_id
      and p.status not in ('signing_up', 'ended')
      and (
        r.share = 'everyone'
        or (r.share = 'coached' and p.status in ('active', 'paused'))
        or (r.share = 'chosen' and exists (select 1 from public.recipe_clients c where c.recipe_id = r.id and c.client_id = p.id))
        or exists (
          select 1 from public.plan_meals m
          join public.day_types d on d.id = m.day_type_id
          join public.nutrition_plans n on n.id = d.plan_id
          where m.recipe_id = r.id and m.client_id = p.id and n.is_live
        )
        or exists (
          select 1 from public.meal_options o
          join public.plan_meals m on m.id = o.meal_id
          join public.day_types d on d.id = m.day_type_id
          join public.nutrition_plans n on n.id = d.plan_id
          where o.recipe_id = r.id and o.client_id = p.id and n.is_live
        )
      )
  );
$$;

-- Group chats: the group's own coach, not any coach.
create or replace function public.can_post_in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.owns_group(g::text) or exists (
    select 1 from public.chat_group_members m join public.chat_groups cg on cg.id = m.group_id
    where m.group_id = g and m.client_id = auth.uid() and not m.muted and cg.who_can_post = 'all'
  );
$$;

create or replace function public.group_people(g uuid)
returns table (id uuid, first_name text, is_coach boolean, is_member boolean)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''), 'Member'),
         p.role::text = 'coach',
         exists (select 1 from public.chat_group_members m where m.group_id = g and m.client_id = p.id)
  from public.profiles p
  join public.chat_groups cg on cg.id = g
  where (public.owns_group(g::text) or public.in_chat_group(g))
    and (p.id = cg.coach_id
         or p.id in (select client_id from public.chat_group_members where group_id = g)
         or p.id in (select sender_id from public.group_messages where group_id = g));
$$;

create or replace function public.flag_group_message(msg uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m record;
begin
  select gm.id, gm.body, gm.sender_id, cg.name, cg.coach_id into m
  from public.group_messages gm join public.chat_groups cg on cg.id = gm.group_id
  where gm.id = msg and (public.owns_group(gm.group_id::text) or public.in_chat_group(gm.group_id));
  if m.id is null then raise exception 'Message not found'; end if;
  if m.coach_id is null then return; end if;
  insert into public.coach_tasks (coach_id, client_id, title, note)
  values (m.coach_id, auth.uid(), left('Flagged in ' || m.name, 200),
          left('Post: ' || coalesce(m.body, '(photo)') || E'\nFlagged by a member. Open the group to see it.', 2000));
end;
$$;

-- Auto-join group chats: only the groups of the client's own coach.
create or replace function public.chat_group_auto_members() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status::text = 'active' and (tg_op = 'INSERT' or old.status::text is distinct from 'active') then
    insert into public.chat_group_members (group_id, client_id)
    select id, new.id from public.chat_groups where auto_add and coach_id = new.coach_id
    on conflict do nothing;
  elsif new.status::text = 'ended' and tg_op = 'UPDATE' and old.status::text <> 'ended' then
    delete from public.chat_group_members where client_id = new.id;
  end if;
  return new;
end;
$$;

-- A brand new database (e.g. a fresh copy): the first account made a coach starts the business,
-- and everyone already signed up joins it. A later coach with no business joins the owner's.
create or replace function public.coach_business_on_promote() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  owner_id uuid := (select id from public.coaches where is_owner);
begin
  if new.role::text = 'coach' and new.coach_id is null then
    if owner_id is null then
      insert into public.coaches (id, name, is_owner) values (new.id, coalesce(nullif(new.full_name, ''), 'Coach'), true)
      on conflict (id) do update set is_owner = true;
      new.coach_id := new.id;
      update public.profiles set coach_id = new.id where coach_id is null and id <> new.id;
      update public.templates set coach_id = new.id where coach_id is null;
      update public.packages set coach_id = new.id where coach_id is null;
      update public.support_saved_replies set coach_id = new.id where coach_id is null;
      update public.vault_folders set coach_id = new.id where coach_id is null;
      update public.recipes set coach_id = new.id where coach_id is null;
      update public.chat_groups set coach_id = new.id where coach_id is null;
    else
      new.coach_id := owner_id;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_zz_coach_business on public.profiles;
create trigger profiles_zz_coach_business before update of role on public.profiles
  for each row execute function public.coach_business_on_promote();

-- 7. Files ------------------------------------------------------------------------
-- Client files live in a folder named after the client: their coach (only) can read them.

drop policy if exists "set videos: client or coach reads" on storage.objects;
create policy "set videos: client or coach reads" on storage.objects for select
  using (bucket_id = 'set-videos' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "menu photos: client or coach reads" on storage.objects;
create policy "menu photos: client or coach reads" on storage.objects for select
  using (bucket_id = 'menu-photos' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "progress photos: client or coach reads" on storage.objects;
create policy "progress photos: client or coach reads" on storage.objects for select
  using (bucket_id = 'progress-photos' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "checkin replies: client or coach reads" on storage.objects;
create policy "checkin replies: client or coach reads" on storage.objects for select
  using (bucket_id = 'checkin-replies' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "checkin replies: coach uploads" on storage.objects;
create policy "checkin replies: coach uploads" on storage.objects for insert
  with check (bucket_id = 'checkin-replies' and (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[]));
drop policy if exists "message files: own folder or coach uploads" on storage.objects;
create policy "message files: own folder or coach uploads" on storage.objects for insert
  with check (bucket_id = 'message-files' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "message files: own folder or coach reads" on storage.objects;
create policy "message files: own folder or coach reads" on storage.objects for select
  using (bucket_id = 'message-files' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "coach deletes client files" on storage.objects;
create policy "coach deletes client files" on storage.objects for delete
  using (bucket_id = any (array['set-videos', 'menu-photos', 'progress-photos', 'checkin-replies', 'message-files'])
         and (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[]));

-- Exercise demo videos: everyone signed in can play them. The platform admin manages the shared
-- ones (folder "coach"); another coach can only add or remove in a folder named after their business.
drop policy if exists "exercise demos: coach uploads" on storage.objects;
create policy "exercise demos: coach uploads" on storage.objects for insert
  with check (bucket_id = 'exercise-demos'
              and (((storage.foldername(name))[1] = public.my_coach_id()::text and public.is_coach_of(public.my_coach_id()))
                   or ((storage.foldername(name))[1] = 'coach' and public.is_platform_admin())));
drop policy if exists "exercise demos: coach deletes" on storage.objects;
create policy "exercise demos: coach deletes" on storage.objects for delete
  using (bucket_id = 'exercise-demos'
         and (((storage.foldername(name))[1] = public.my_coach_id()::text and public.is_coach_of(public.my_coach_id()))
              or ((storage.foldername(name))[1] = 'coach' and public.is_platform_admin())));

-- Vault, recipe photos and group files sit in a folder named after their folder, recipe or group.
drop policy if exists "vault files: coach uploads" on storage.objects;
create policy "vault files: coach uploads" on storage.objects for insert
  with check (bucket_id = 'vault' and public.owns_vault_folder((storage.foldername(name))[1]));
drop policy if exists "vault files: coach deletes" on storage.objects;
create policy "vault files: coach deletes" on storage.objects for delete
  using (bucket_id = 'vault' and public.owns_vault_folder((storage.foldername(name))[1]));
drop policy if exists "recipe photos: coach uploads" on storage.objects;
create policy "recipe photos: coach uploads" on storage.objects for insert
  with check (bucket_id = 'recipe-photos' and public.owns_recipe((storage.foldername(name))[1]));
drop policy if exists "recipe photos: coach deletes" on storage.objects;
create policy "recipe photos: coach deletes" on storage.objects for delete
  using (bucket_id = 'recipe-photos' and public.owns_recipe((storage.foldername(name))[1]));
drop policy if exists "group files: coach deletes" on storage.objects;
create policy "group files: coach deletes" on storage.objects for delete
  using (bucket_id = 'group-files' and public.owns_group((storage.foldername(name))[1]));
drop policy if exists "group files: members upload" on storage.objects;
create policy "group files: members upload" on storage.objects for insert
  with check (bucket_id = 'group-files' and (public.owns_group((storage.foldername(name))[1]) or public.in_chat_group_folder((storage.foldername(name))[1])));
drop policy if exists "group files: members read" on storage.objects;
create policy "group files: members read" on storage.objects for select
  using (bucket_id = 'group-files' and (public.owns_group((storage.foldername(name))[1]) or public.in_chat_group_folder((storage.foldername(name))[1])));

-- 8. Check nothing was missed ---------------------------------------------------------
-- Every rule and every function that gives a coach access must now name the business.

do $$
declare
  left_over text;
begin
  select string_agg(schemaname || '.' || tablename || ': ' || policyname, E'\n') into left_over
  from pg_policies
  where schemaname in ('public', 'storage')
    and (coalesce(qual, '') || coalesce(with_check, '')) ~ '(^|[^_a-z])is_coach\(\)';
  if left_over is not null then
    raise exception E'These rules still let any coach in:\n%', left_over;
  end if;

  select string_agg(p.proname, ', ') into left_over
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.prosrc ~ 'is_coach\(\)'
    and p.proname not in ('is_coach', 'is_coach_of', 'my_client_ids', 'is_my_client', 'is_platform_admin',
                          'library_coach_default', 'coach_can_edit_library',
                          -- these only ask "is the person acting a coach?"; the table rules above decide which rows
                          'guard_profile_update', 'guard_group_member_update', 'own_day_targets');
  if left_over is not null then
    raise exception 'These functions still let any coach in: %', left_over;
  end if;
  if exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) then
    raise exception 'A table has no row level security';
  end if;
end $$;

commit;
