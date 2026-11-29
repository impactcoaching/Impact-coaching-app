-- Intensifier logs. Clients can now note the weight and reps for each drop, mini-set or
-- cluster of an intensifier, so they (and Adam) can see progress over time.
-- Stored with the set it belongs to, as a short list like
--   [{"weight_kg": 40, "reps": 8}, {"weight_kg": 32.5, "reps": 6}]
-- set_logs already has row level security: the client reads and writes their own rows,
-- the coach (public.is_coach()) reads all. No new table, so no new policies needed.

alter table public.set_logs
  add column if not exists intensifier_parts jsonb;

alter table public.set_logs
  drop constraint if exists set_logs_intensifier_parts_valid;
alter table public.set_logs
  add constraint set_logs_intensifier_parts_valid check (
    intensifier_parts is null
    or (jsonb_typeof(intensifier_parts) = 'array' and jsonb_array_length(intensifier_parts) <= 12)
  );
