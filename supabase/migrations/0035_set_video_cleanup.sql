-- 0035: clients can send a video of any set; clips tidy themselves up after 8 weeks (Adam, 30 Nov 2026 NZ).
--   set_logs.video_keep: Adam taps "Keep" on a clip he wants to hold on to; kept clips are never cleared.
--   Adam (the coach) may now update set_logs, only so he can keep a clip or clear one that's been deleted.
--   Clearing old clips runs from the app when Adam opens his dashboard (Supabase only lets files be
--   deleted through its storage API, which Adam's own login is allowed to do for set videos).
-- Safe to run more than once.

alter table public.set_logs add column if not exists video_keep boolean not null default false;

drop policy if exists "set logs: coach updates" on public.set_logs;
create policy "set logs: coach updates" on public.set_logs for update using (public.is_coach()) with check (public.is_coach());

-- Finds old clips quickly.
create index if not exists set_logs_old_videos on public.set_logs (created_at)
  where video_path is not null and not video_keep;
