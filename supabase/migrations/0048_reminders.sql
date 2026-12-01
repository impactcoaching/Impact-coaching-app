-- Self-guided reminder emails (Adam, 1 Dec 2026 NZ): the day a check-in is due, 3 days later if it's still not done,
-- and after 3 days with no weigh-in. Sent once a day by /api/cron/reminders (a Vercel cron). Nothing needs Adam.
-- Clients can turn the emails off on their Account page. Safe to run more than once.

alter table public.sg_plans add column if not exists reminder_emails boolean not null default true;

-- One row per email sent, so no one gets the same reminder twice.
create table if not exists public.sg_reminders (
  client_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('due', 'late', 'weigh')),
  for_date date not null,           -- the check-in due date, or the last weigh-in date
  sent_at timestamptz not null default now(),
  primary key (client_id, kind, for_date)
);
alter table public.sg_reminders enable row level security;
drop policy if exists "sg reminders: read own or coach" on public.sg_reminders;
create policy "sg reminders: read own or coach" on public.sg_reminders for select using (client_id = auth.uid() or public.is_coach());
-- Only the server (service key) writes here.
grant select, insert, update, delete on public.sg_reminders to service_role;
grant select on public.sg_reminders to authenticated;

-- Reminder emails on or off, for the signed-in client.
create or replace function public.set_reminder_emails(on_off boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update sg_plans set reminder_emails = on_off where client_id = auth.uid();
end $$;
revoke all on function public.set_reminder_emails(boolean) from public, anon;
grant execute on function public.set_reminder_emails(boolean) to authenticated;
