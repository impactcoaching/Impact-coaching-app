-- The coach logs a workout with a client in person (View as client, then Start on a session).
-- The log is the client's, so it shows in their Recent workouts and counts for next time's numbers.
-- logged_by says who logged it, so the client's app reads "Logged with <coach>" and the coach's reads "Logged by you".
-- The app saves these through the server key after checking it's the coach, so no new policies are needed.
-- Optional: logging works without this, just without the label. Run after 0070_meal_options.sql. Safe to run more than once.

alter table public.workout_logs add column if not exists logged_by uuid references public.profiles (id) on delete set null;
