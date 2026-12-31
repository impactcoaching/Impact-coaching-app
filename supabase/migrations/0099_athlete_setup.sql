-- Athlete setup (sport, position, season, match day, club nights), sessions split into blocks,
-- and logging that fits the exercise: seconds, centimetres and metres beside kg and reps.
-- Main database only. Safe to run more than once. Nothing changes for clients who aren't marked as athletes.
--
-- Only new columns on tables that already have row level security, so the existing rules apply:
-- the client reads their own settings and plan and logs their own sets, and only their coach (0078) sees them.

alter table public.client_settings add column if not exists athlete jsonb;
alter table public.client_settings drop constraint if exists client_settings_athlete_shape;
alter table public.client_settings add constraint client_settings_athlete_shape
  check (athlete is null or (jsonb_typeof(athlete) = 'object' and athlete ? 'sport' and athlete ? 'season'));

-- Which part of the session an exercise belongs to. Null = worked out from the exercise.
alter table public.workout_exercises add column if not exists block text;
alter table public.workout_exercises drop constraint if exists workout_exercises_block_valid;
alter table public.workout_exercises add constraint workout_exercises_block_valid
  check (block is null or block in ('Speed', 'Power', 'Strength', 'Robustness', 'Trunk'));

-- What a set measured, when it wasn't kg and reps.
alter table public.set_logs add column if not exists secs numeric(7, 2);
alter table public.set_logs add column if not exists cm numeric(5, 1);
alter table public.set_logs add column if not exists metres numeric(7, 1);
alter table public.set_logs drop constraint if exists set_logs_measures_valid;
alter table public.set_logs add constraint set_logs_measures_valid
  check ((secs is null or secs between 0 and 3600) and (cm is null or cm between 0 and 2000) and (metres is null or metres between 0 and 20000));

-- So the server finds the columns straight away.
notify pgrst, 'reload schema';
