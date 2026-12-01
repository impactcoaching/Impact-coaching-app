-- Help centre and Contact support (Adam, 1 Dec 2026 NZ). Every plan gets the help centre. Self-guided and trial
-- clients can send a support request; Adam replies within 2 working days from Coach > Support. Coached clients
-- keep using Messages. Safe to run more than once.

-- One request per question.
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null check (topic in ('app', 'billing', 'plan', 'other')),
  subject text not null check (char_length(subject) between 1 and 120),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_requests_client on public.support_requests (client_id, created_at desc);
create index if not exists support_requests_status on public.support_requests (status, created_at);
alter table public.support_requests enable row level security;
drop policy if exists "support requests: read own or coach" on public.support_requests;
create policy "support requests: read own or coach" on public.support_requests for select using (client_id = auth.uid() or public.is_coach());
drop policy if exists "support requests: client adds own" on public.support_requests;
create policy "support requests: client adds own" on public.support_requests for insert with check (client_id = auth.uid() or public.is_coach());
drop policy if exists "support requests: update own or coach" on public.support_requests;
create policy "support requests: update own or coach" on public.support_requests for update using (client_id = auth.uid() or public.is_coach()) with check (client_id = auth.uid() or public.is_coach());
drop policy if exists "support requests: coach deletes" on public.support_requests;
create policy "support requests: coach deletes" on public.support_requests for delete using (public.is_coach());
grant select, insert, update, delete on public.support_requests to authenticated;

-- The conversation on a request: the client's question, Adam's replies, any follow-ups.
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.support_requests (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_request on public.support_messages (request_id, created_at);
alter table public.support_messages enable row level security;
drop policy if exists "support messages: read own or coach" on public.support_messages;
create policy "support messages: read own or coach" on public.support_messages for select using (
  public.is_coach() or exists (select 1 from public.support_requests r where r.id = request_id and r.client_id = auth.uid())
);
drop policy if exists "support messages: add own or coach" on public.support_messages;
create policy "support messages: add own or coach" on public.support_messages for insert with check (
  sender_id = auth.uid() and (public.is_coach() or exists (select 1 from public.support_requests r where r.id = request_id and r.client_id = auth.uid()))
);
drop policy if exists "support messages: coach deletes" on public.support_messages;
create policy "support messages: coach deletes" on public.support_messages for delete using (public.is_coach());
grant select, insert, delete on public.support_messages to authenticated;

-- A new message sets the request's status: Adam's reply makes it answered, the client's makes it open again.
create or replace function public.support_message_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update support_requests
     set status = case when exists (select 1 from profiles where id = new.sender_id and role = 'coach') then 'answered' else 'open' end,
         updated_at = now()
   where id = new.request_id;
  return new;
end $$;
drop trigger if exists support_message_status on public.support_messages;
create trigger support_message_status after insert on public.support_messages for each row execute function public.support_message_status();

-- Adam's saved replies. Coach only.
create table if not exists public.support_saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
alter table public.support_saved_replies enable row level security;
drop policy if exists "saved replies: coach only" on public.support_saved_replies;
create policy "saved replies: coach only" on public.support_saved_replies for all using (public.is_coach()) with check (public.is_coach());
grant select, insert, update, delete on public.support_saved_replies to authenticated;

-- Help articles Adam writes himself (often from a reply). The starter articles live in the app's code.
-- Clients see published ones for their plan; Adam sees and edits them all.
create table if not exists public.help_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 6000),
  category text not null default 'start' check (category in ('start', 'plan', 'food', 'train', 'bill', 'health')),
  plans text[] not null default '{self,coached,trial}',
  keywords text not null default '',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.help_articles enable row level security;
drop policy if exists "help articles: read published or coach" on public.help_articles;
create policy "help articles: read published or coach" on public.help_articles for select using (published or public.is_coach());
drop policy if exists "help articles: coach writes" on public.help_articles;
create policy "help articles: coach writes" on public.help_articles for all using (public.is_coach()) with check (public.is_coach());
grant select, insert, update, delete on public.help_articles to authenticated;
