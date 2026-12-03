-- Group chats: the coach makes a group (a prep team, everyone, ...), picks who's in it,
-- and everyone in it can post text and photos. The coach can mute a member (they can read
-- but not post), remove them, or make a group "only the coach posts" (announcements).
-- No alerts: new posts show as unread counts only.
--
-- Privacy: a client only sees the groups they're in, and only first names of the other people
-- in them (through group_people()). Nothing else about other clients is shared.
--
-- Run after 0068, on BOTH databases (main app and coach-trial). Safe to run more than once.

create table if not exists public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  who_can_post text not null default 'all' check (who_can_post in ('all', 'coach')),
  auto_add boolean not null default false,   -- add new coaching clients automatically
  coach_read_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.chat_group_members (
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  muted boolean not null default false,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (group_id, client_id)
);
create index if not exists chat_group_members_client on public.chat_group_members (client_id);

create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text check (body is null or char_length(body) <= 4000),
  attachment_path text,
  attachment_type text check (attachment_type in ('image', 'video')),
  created_at timestamptz not null default now(),
  check (body is not null or attachment_path is not null)
);
create index if not exists group_messages_group on public.group_messages (group_id, created_at desc);

-- Helpers (security definer so policies don't loop through each other).
create or replace function public.in_chat_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_group_members where group_id = g and client_id = auth.uid());
$$;

create or replace function public.can_post_in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_coach() or exists (
    select 1 from public.chat_group_members m join public.chat_groups cg on cg.id = m.group_id
    where m.group_id = g and m.client_id = auth.uid() and not m.muted and cg.who_can_post = 'all'
  );
$$;

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.group_messages enable row level security;

drop policy if exists "chat_groups: members read, coach all" on public.chat_groups;
create policy "chat_groups: members read, coach all" on public.chat_groups for select
  using (public.is_coach() or public.in_chat_group(id));
drop policy if exists "chat_groups: coach writes" on public.chat_groups;
create policy "chat_groups: coach writes" on public.chat_groups for all
  using (public.is_coach()) with check (public.is_coach());

-- Clients see only their own membership rows (names of others come from group_people()).
drop policy if exists "chat_group_members: own or coach" on public.chat_group_members;
create policy "chat_group_members: own or coach" on public.chat_group_members for select
  using (client_id = auth.uid() or public.is_coach());
drop policy if exists "chat_group_members: coach adds" on public.chat_group_members;
create policy "chat_group_members: coach adds" on public.chat_group_members for insert
  with check (public.is_coach());
drop policy if exists "chat_group_members: own read mark or coach" on public.chat_group_members;
create policy "chat_group_members: own read mark or coach" on public.chat_group_members for update
  using (client_id = auth.uid() or public.is_coach()) with check (client_id = auth.uid() or public.is_coach());
-- Coach removes anyone; a client can leave.
drop policy if exists "chat_group_members: leave or coach removes" on public.chat_group_members;
create policy "chat_group_members: leave or coach removes" on public.chat_group_members for delete
  using (client_id = auth.uid() or public.is_coach());

-- A client may only move their own "read up to" mark, never unmute themselves.
create or replace function public.guard_group_member_update() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() and (new.muted is distinct from old.muted or new.group_id <> old.group_id
     or new.client_id <> old.client_id or new.joined_at <> old.joined_at) then
    raise exception 'Only the coach can change that';
  end if;
  return new;
end;
$$;
drop trigger if exists chat_group_members_guard on public.chat_group_members;
create trigger chat_group_members_guard before update on public.chat_group_members
  for each row execute function public.guard_group_member_update();

drop policy if exists "group_messages: members read" on public.group_messages;
create policy "group_messages: members read" on public.group_messages for select
  using (public.is_coach() or public.in_chat_group(group_id));
drop policy if exists "group_messages: post if allowed" on public.group_messages;
create policy "group_messages: post if allowed" on public.group_messages for insert
  with check (sender_id = auth.uid() and public.can_post_in_group(group_id));
-- A finished trial can read but not post.
drop policy if exists "trial over: read only" on public.group_messages;
create policy "trial over: read only" on public.group_messages as restrictive for insert to authenticated
  with check (public.can_add());
-- Coach deletes any post; anyone deletes their own.
drop policy if exists "group_messages: delete own or coach" on public.group_messages;
create policy "group_messages: delete own or coach" on public.group_messages for delete
  using (sender_id = auth.uid() or public.is_coach());

grant select, insert, update, delete on public.chat_groups, public.chat_group_members, public.group_messages to authenticated;

-- First names of the people in a group (members, the coach, and anyone who has posted).
-- Only for the coach or a member of that group.
create or replace function public.group_people(g uuid)
returns table (id uuid, first_name text, is_coach boolean, is_member boolean)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''), 'Member'),
         p.role::text = 'coach',
         exists (select 1 from public.chat_group_members m where m.group_id = g and m.client_id = p.id)
  from public.profiles p
  where (public.is_coach() or public.in_chat_group(g))
    and (p.role::text = 'coach'
         or p.id in (select client_id from public.chat_group_members where group_id = g)
         or p.id in (select sender_id from public.group_messages where group_id = g));
$$;
grant execute on function public.group_people(uuid) to authenticated;

-- Flag a post to the coach: lands in the coach's Tasks (no alert).
create or replace function public.flag_group_message(msg uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m record;
  coach uuid;
begin
  select gm.id, gm.body, gm.sender_id, cg.name into m
  from public.group_messages gm join public.chat_groups cg on cg.id = gm.group_id
  where gm.id = msg and (public.is_coach() or public.in_chat_group(gm.group_id));
  if m.id is null then raise exception 'Message not found'; end if;
  select id into coach from public.profiles where role::text = 'coach' order by created_at limit 1;
  if coach is null then return; end if;
  insert into public.coach_tasks (coach_id, client_id, title, note)
  values (coach, auth.uid(), left('Flagged in ' || m.name, 200),
          left('Post: ' || coalesce(m.body, '(photo)') || E'\nFlagged by a member. Open the group to see it.', 2000));
end;
$$;
grant execute on function public.flag_group_message(uuid) to authenticated;

-- New coaching clients join "add automatically" groups; ended clients leave all groups.
create or replace function public.chat_group_auto_members() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status::text = 'active' and (tg_op = 'INSERT' or old.status::text is distinct from 'active') then
    insert into public.chat_group_members (group_id, client_id)
    select id, new.id from public.chat_groups where auto_add
    on conflict do nothing;
  elsif new.status::text = 'ended' and tg_op = 'UPDATE' and old.status::text <> 'ended' then
    delete from public.chat_group_members where client_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_chat_groups on public.profiles;
create trigger profiles_chat_groups after insert or update of status on public.profiles
  for each row execute function public.chat_group_auto_members();

-- Photos and videos posted in groups: group-files/<group id>/<file>. Members and the coach.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('group-files', 'group-files', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

create or replace function public.in_chat_group_folder(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_group_members where group_id::text = folder and client_id = auth.uid());
$$;

drop policy if exists "group files: members upload" on storage.objects;
create policy "group files: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-files' and (public.is_coach() or public.in_chat_group_folder((storage.foldername(name))[1])));
drop policy if exists "group files: members read" on storage.objects;
create policy "group files: members read" on storage.objects for select to authenticated
  using (bucket_id = 'group-files' and (public.is_coach() or public.in_chat_group_folder((storage.foldername(name))[1])));
drop policy if exists "group files: coach deletes" on storage.objects;
create policy "group files: coach deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'group-files' and public.is_coach());
