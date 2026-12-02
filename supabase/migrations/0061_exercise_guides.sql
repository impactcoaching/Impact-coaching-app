-- 0061: how-to guides and muscles worked for each exercise (Adam, 2 Dec 2026).
--   guide: {"setup": "...", "steps": ["..."], "cues": ["..."], "mistake": "..."}
--   muscles_main / muscles_also: muscle keys from src/lib/muscles.ts (chest, upperchest, lats, glutes...).
-- Exercises Adam adds himself start with an empty guide he can fill in from the Library.
-- The guide content for the existing library is in 0062_exercise_guides_part1..4.sql (run those after this).
-- Exercises already have row level security (anyone signed in reads, only the coach writes), so nothing new is needed.
-- Safe to run more than once.

alter table public.exercises add column if not exists guide jsonb not null default '{}'::jsonb;
alter table public.exercises add column if not exists muscles_main text[] not null default '{}';
alter table public.exercises add column if not exists muscles_also text[] not null default '{}';

-- Tell the API about the new columns straight away.
notify pgrst, 'reload schema';
