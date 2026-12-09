-- 0086: bring a programme over from another app (Library > Programmes > Import a programme).
--
-- plan_imports  one row per file read by the AI, so each coach business has a monthly limit
--               (IMPORT_MONTHLY_CAP in src/lib/plan-import.ts). Only that business sees its rows.
-- plan-imports  a private storage bucket. Files sit in the coach's own folder (<user id>/...) only
--               while they're read, and are deleted straight after.
--
-- Run on the main database (and the coach-trial copy if it's still running). Safe to run more than once.

begin;

create table if not exists public.plan_imports (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid references public.coaches (id) on delete cascade default public.default_coach_id(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  kind text not null default 'training' check (kind in ('training', 'nutrition')),
  files int not null default 0 check (files between 0 and 20),
  ok boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists plan_imports_coach on public.plan_imports (coach_id, created_at desc);

alter table public.plan_imports enable row level security;
drop policy if exists "plan imports: coach reads" on public.plan_imports;
create policy "plan imports: coach reads" on public.plan_imports for select using (public.is_coach_of(coach_id));
drop policy if exists "plan imports: coach adds" on public.plan_imports;
create policy "plan imports: coach adds" on public.plan_imports for insert with check (public.is_coach_of(coach_id) and created_by = auth.uid());
drop policy if exists "plan imports: coach updates" on public.plan_imports;
create policy "plan imports: coach updates" on public.plan_imports for update using (public.is_coach_of(coach_id) and created_by = auth.uid());
grant select, insert, update on public.plan_imports to authenticated;
grant select, insert, update, delete on public.plan_imports to service_role;

-- Files: private, 10 MB each, PDFs and pictures only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('plan-imports', 'plan-imports', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Only a coach, and only in their own folder.
drop policy if exists "plan import files: coach uploads" on storage.objects;
create policy "plan import files: coach uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'plan-imports' and (storage.foldername(name))[1] = auth.uid()::text and public.is_coach_of(public.my_coach_id()));
drop policy if exists "plan import files: coach reads own" on storage.objects;
create policy "plan import files: coach reads own" on storage.objects for select to authenticated
  using (bucket_id = 'plan-imports' and (storage.foldername(name))[1] = auth.uid()::text and public.is_coach_of(public.my_coach_id()));
drop policy if exists "plan import files: coach deletes own" on storage.objects;
create policy "plan import files: coach deletes own" on storage.objects for delete to authenticated
  using (bucket_id = 'plan-imports' and (storage.foldername(name))[1] = auth.uid()::text);

commit;
