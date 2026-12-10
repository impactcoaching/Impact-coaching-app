-- 0088: custom forms. A coach builds questionnaires (welcome, end of block review, anything), sends them to
-- clients or adds them to their check-in, and reads the answers on the client's page.
--
--   * forms                 a coach's form: title, note at the top, questions (jsonb list, checked by the app).
--   * form_sends            one form sent to one client. Keeps its own copy of the questions, so editing the
--                           form later never muddles answers already given. Answers save as the client goes
--                           (status 'open') and lock when sent ('done').
--   * form_repeats          "send again every N weeks" for one client; the daily job sends the next one.
--   * form_checkin_clients  forms asked at every check-in for these clients. Each check-in's answers are saved
--                           as a 'done' form_sends row linked to that check-in.
--   * form-photos bucket    photo answers, private, in the client's own folder (<client id>/<file>).
--
-- Answers can hold health details, so: a client only ever sees their own, and only THEIR coach sees them.
-- Clients never write form_sends directly; they go through save_form_answers / answer_checkin_form below.
-- Safe to run more than once. Main database only.

create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default public.default_coach_id() references public.coaches (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  intro text check (intro is null or char_length(intro) <= 600),
  category text not null default 'review' check (category in ('welcome', 'review', 'lifestyle', 'other')),
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists forms_coach on public.forms (coach_id, updated_at desc);

create table if not exists public.form_sends (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default public.default_coach_id() references public.coaches (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  form_id uuid references public.forms (id) on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  intro text check (intro is null or char_length(intro) <= 600),
  message text check (message is null or char_length(message) <= 500),
  questions jsonb not null check (jsonb_typeof(questions) = 'array'),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  status text not null default 'open' check (status in ('open', 'done')),
  due_on date,
  checkin_id uuid references public.checkins (id) on delete set null,
  reminded_on date,
  submitted_at timestamptz,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists form_sends_client on public.form_sends (client_id, created_at desc);
create index if not exists form_sends_coach on public.form_sends (coach_id, status, submitted_at desc);
create index if not exists form_sends_checkin on public.form_sends (checkin_id) where checkin_id is not null;

create table if not exists public.form_repeats (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default public.default_coach_id() references public.coaches (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  every_weeks int not null check (every_weeks in (2, 4, 6, 8, 12)),
  due_days int check (due_days is null or due_days between 0 and 30),
  message text check (message is null or char_length(message) <= 500),
  next_on date not null,
  created_at timestamptz not null default now(),
  unique (form_id, client_id)
);
create index if not exists form_repeats_next on public.form_repeats (next_on);

create table if not exists public.form_checkin_clients (
  form_id uuid not null references public.forms (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  coach_id uuid not null default public.default_coach_id() references public.coaches (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (form_id, client_id)
);
create index if not exists form_checkin_clients_client on public.form_checkin_clients (client_id);

drop trigger if exists forms_touch on public.forms;
create trigger forms_touch before update on public.forms for each row execute function public.touch_updated_at();
drop trigger if exists form_sends_touch on public.form_sends;
create trigger form_sends_touch before update on public.form_sends for each row execute function public.touch_updated_at();

alter table public.forms enable row level security;
alter table public.form_sends enable row level security;
alter table public.form_repeats enable row level security;
alter table public.form_checkin_clients enable row level security;

-- forms: the coach's own. A client can read a form only while it's part of their check-in.
drop policy if exists "forms: coach" on public.forms;
create policy "forms: coach" on public.forms for all
  using (public.is_coach_of(coach_id)) with check (public.is_coach_of(coach_id));
drop policy if exists "forms: client reads check-in forms" on public.forms;
create policy "forms: client reads check-in forms" on public.forms for select
  using (exists (select 1 from public.form_checkin_clients x where x.form_id = forms.id and x.client_id = auth.uid()));

-- form_sends: the client reads their own; their coach reads and manages them.
drop policy if exists "form sends: client or coach reads" on public.form_sends;
create policy "form sends: client or coach reads" on public.form_sends for select
  using (client_id = auth.uid() or client_id = any ((select public.my_client_ids())::uuid[]));
drop policy if exists "form sends: coach adds" on public.form_sends;
create policy "form sends: coach adds" on public.form_sends for insert
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.is_coach_of(coach_id));
drop policy if exists "form sends: coach updates" on public.form_sends;
create policy "form sends: coach updates" on public.form_sends for update
  using (client_id = any ((select public.my_client_ids())::uuid[]))
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.is_coach_of(coach_id));
drop policy if exists "form sends: coach deletes" on public.form_sends;
create policy "form sends: coach deletes" on public.form_sends for delete
  using (client_id = any ((select public.my_client_ids())::uuid[]));

drop policy if exists "form repeats: coach" on public.form_repeats;
create policy "form repeats: coach" on public.form_repeats for all
  using (client_id = any ((select public.my_client_ids())::uuid[]))
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.is_coach_of(coach_id));

drop policy if exists "form checkin clients: client or coach reads" on public.form_checkin_clients;
create policy "form checkin clients: client or coach reads" on public.form_checkin_clients for select
  using (client_id = auth.uid() or client_id = any ((select public.my_client_ids())::uuid[]));
drop policy if exists "form checkin clients: coach writes" on public.form_checkin_clients;
create policy "form checkin clients: coach writes" on public.form_checkin_clients for all
  using (client_id = any ((select public.my_client_ids())::uuid[]))
  with check (client_id = any ((select public.my_client_ids())::uuid[]) and public.is_coach_of(coach_id));

grant select, insert, update, delete on public.forms, public.form_sends, public.form_repeats, public.form_checkin_clients to authenticated;
grant select, insert, update, delete on public.forms, public.form_sends, public.form_repeats, public.form_checkin_clients to service_role;

-- ---------- client answers ----------

-- Save answers as the client goes; p_submit locks them and tells the coach. Only their own, only while open.
create or replace function public.save_form_answers(p_send uuid, p_answers jsonb, p_submit boolean default false)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text) > 100000 then
    raise exception 'answers not valid';
  end if;
  if not public.can_add() then
    raise exception 'read only' using errcode = '42501';
  end if;
  update public.form_sends
     set answers = p_answers,
         status = case when p_submit then 'done' else status end,
         submitted_at = case when p_submit then now() else submitted_at end
   where id = p_send and client_id = auth.uid() and status = 'open';
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.save_form_answers(uuid, jsonb, boolean) from public;
grant execute on function public.save_form_answers(uuid, jsonb, boolean) to authenticated;

-- A form that's part of the client's check-in, answered with that check-in. Copies the questions from the form.
create or replace function public.answer_checkin_form(p_form uuid, p_checkin uuid, p_answers jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare f public.forms; new_id uuid;
begin
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text) > 100000 then
    raise exception 'answers not valid';
  end if;
  if not exists (select 1 from public.form_checkin_clients x where x.form_id = p_form and x.client_id = auth.uid()) then
    raise exception 'not your form' using errcode = '42501';
  end if;
  if not exists (select 1 from public.checkins c where c.id = p_checkin and c.client_id = auth.uid()) then
    raise exception 'not your check-in' using errcode = '42501';
  end if;
  select * into f from public.forms where id = p_form;
  insert into public.form_sends (coach_id, client_id, form_id, title, intro, questions, answers, status, checkin_id, submitted_at)
  values (f.coach_id, auth.uid(), f.id, f.title, f.intro, f.questions, p_answers, 'done', p_checkin, now())
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.answer_checkin_form(uuid, uuid, jsonb) from public;
grant execute on function public.answer_checkin_form(uuid, uuid, jsonb) to authenticated;

-- ---------- photo answers ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('form-photos', 'form-photos', false, 20971520, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "form photos: client uploads own" on storage.objects;
create policy "form photos: client uploads own" on storage.objects for insert to authenticated
  with check (bucket_id = 'form-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "form photos: client or coach reads" on storage.objects;
create policy "form photos: client or coach reads" on storage.objects for select to authenticated
  using (bucket_id = 'form-photos' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
drop policy if exists "form photos: client or coach deletes" on storage.objects;
create policy "form photos: client or coach deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'form-photos' and ((storage.foldername(name))[1] = auth.uid()::text or (storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])));
