-- The Vault: Adam's folders of guides, PDFs, images, videos and links for clients.
--
--   * vault_folders.share: who sees the folder.
--       'nobody'   still being put together (only Adam sees it)
--       'everyone' every client with the app (coached, self-guided and trials)
--       'coached'  coaching clients only (active or paused)
--       'chosen'   only the clients ticked in vault_folder_clients
--   * vault_items: a file (in the private 'vault' storage bucket, at <folder id>/<file>) or a link.
--   * Clients can only read folders, items and files shared with them. Only Adam can change anything.
--
-- Doesn't depend on 0064 (coach tasks), so either order is fine. Safe to run more than once.
-- Run it on BOTH databases: the main app and the coach-trial copy.

create table if not exists public.vault_folders (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  blurb text check (blurb is null or char_length(blurb) <= 300),
  share text not null default 'nobody' check (share in ('nobody', 'everyone', 'coached', 'chosen')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vault_folder_clients (
  folder_id uuid not null references public.vault_folders (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  primary key (folder_id, client_id)
);
create index if not exists vault_folder_clients_client on public.vault_folder_clients (client_id);

create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.vault_folders (id) on delete cascade,
  kind text not null check (kind in ('file', 'link')),
  title text not null check (char_length(title) between 1 and 120),
  note text check (note is null or char_length(note) <= 500),
  url text check (url is null or (char_length(url) <= 2000 and url ~* '^https?://')),
  file_path text,
  file_type text,
  file_size bigint,
  position int not null default 0,
  created_at timestamptz not null default now(),
  check ((kind = 'link' and url is not null) or (kind = 'file' and file_path is not null))
);
create index if not exists vault_items_folder on public.vault_items (folder_id, position);

drop trigger if exists vault_folders_touch on public.vault_folders;
create trigger vault_folders_touch before update on public.vault_folders
  for each row execute function public.touch_updated_at();

-- Can the signed-in person see this folder? Takes text so the storage policy can pass the first part of a file path.
create or replace function public.vault_can_see(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_coach() or exists (
    select 1
    from public.vault_folders f
    join public.profiles p on p.id = auth.uid() and p.role = 'client'
    where f.id::text = folder
      and p.status not in ('signing_up', 'ended')
      and (
        f.share = 'everyone'
        or (f.share = 'coached' and p.status in ('active', 'paused'))
        or (f.share = 'chosen' and exists (select 1 from public.vault_folder_clients c where c.folder_id = f.id and c.client_id = p.id))
      )
  );
$$;
grant execute on function public.vault_can_see(text) to authenticated;

alter table public.vault_folders enable row level security;
alter table public.vault_folder_clients enable row level security;
alter table public.vault_items enable row level security;

drop policy if exists "vault folders: shared or coach reads" on public.vault_folders;
create policy "vault folders: shared or coach reads" on public.vault_folders for select
  using (public.vault_can_see(id::text));
drop policy if exists "vault folders: coach writes" on public.vault_folders;
create policy "vault folders: coach writes" on public.vault_folders for all
  using (public.is_coach()) with check (public.is_coach());

drop policy if exists "vault shares: own or coach reads" on public.vault_folder_clients;
create policy "vault shares: own or coach reads" on public.vault_folder_clients for select
  using (client_id = auth.uid() or public.is_coach());
drop policy if exists "vault shares: coach writes" on public.vault_folder_clients;
create policy "vault shares: coach writes" on public.vault_folder_clients for all
  using (public.is_coach()) with check (public.is_coach());

drop policy if exists "vault items: shared or coach reads" on public.vault_items;
create policy "vault items: shared or coach reads" on public.vault_items for select
  using (public.vault_can_see(folder_id::text));
drop policy if exists "vault items: coach writes" on public.vault_items;
create policy "vault items: coach writes" on public.vault_items for all
  using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.vault_folders to authenticated;
grant select, insert, update, delete on public.vault_folder_clients to authenticated;
grant select, insert, update, delete on public.vault_items to authenticated;

-- Files: private bucket, up to 200 MB each (the project-wide upload limit was raised to 200 MB in 0011).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('vault', 'vault', false, 209715200, array[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
    'video/mp4', 'video/quicktime', 'video/webm',
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a'
  ])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vault files: coach uploads" on storage.objects;
create policy "vault files: coach uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'vault' and public.is_coach());
drop policy if exists "vault files: shared or coach reads" on storage.objects;
create policy "vault files: shared or coach reads" on storage.objects for select to authenticated
  using (bucket_id = 'vault' and public.vault_can_see((storage.foldername(name))[1]));
drop policy if exists "vault files: coach deletes" on storage.objects;
create policy "vault files: coach deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'vault' and public.is_coach());
