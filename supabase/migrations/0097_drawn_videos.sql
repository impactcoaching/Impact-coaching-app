-- 0097: drawn-on form videos in a check-in reply (Adam, 29 Dec 2026 NZ).
-- The coach plays a client's set video, draws on it (with their voice if they like) and the recording
-- goes back with the check-in reply.
--
--   * reply_clips: [{"path": "<client id>/<file>", "title": "Romanian deadlift, 60 kg x 10"}]
--   * The files are new videos in the existing private checkin-replies bucket, so they stay with the
--     check-in when the client's original clip is cleared after 8 weeks.
--   * No new rules needed: the check-ins row rules (client sees own, only their coach replies) and the
--     checkin-replies folder rules (0078) already cover both.
--
-- Safe to run more than once. Main database only.

alter table public.checkins add column if not exists reply_clips jsonb not null default '[]'::jsonb;
alter table public.checkins drop constraint if exists checkins_reply_clips_list;
alter table public.checkins add constraint checkins_reply_clips_list
  check (jsonb_typeof(reply_clips) = 'array' and jsonb_array_length(reply_clips) <= 6);

-- So the app sees the new column straight away.
notify pgrst, 'reload schema';
