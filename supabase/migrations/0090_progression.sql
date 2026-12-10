-- Auto progression on an exercise (% of max blocks or top-up), set by the coach in the session builder.
-- Main database only. Safe to run more than once.
-- One jsonb column on workout_exercises, so the existing rules apply: the client reads their own,
-- and only their coach (0078) reads and changes it. Where the client is up to is worked out from
-- their logged sets (src/lib/progression.ts), so nothing else is stored.

alter table public.workout_exercises add column if not exists progression jsonb;

alter table public.workout_exercises drop constraint if exists workout_exercises_progression_shape;
alter table public.workout_exercises add constraint workout_exercises_progression_shape
  check (progression is null or (jsonb_typeof(progression) = 'object' and progression->>'type' in ('pct', 'topup')));

-- So the server finds this column straight away.
notify pgrst, 'reload schema';
