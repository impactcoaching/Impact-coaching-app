-- Every client (coached, trial and self-guided) can build their own workouts, and add sets or exercises mid-session.
--
--   * Own workouts: 0040_own_plans.sql let only self-guided clients write their "My workouts" programme.
--     These policies drop that, so any client can. The programme is still never is_live, so Adam's programme
--     stays the plan, and can_add() still stops a finished trial or an unpaid self-guided account saving new things.
--   * set_logs.added: a set or exercise the client added on top of the plan for that one session, so Adam can see
--     what they did beyond what he wrote. Adam's programme itself never changes.
-- Own meal days stay self-guided only (0040). Run after 0049_support.sql. Safe to run more than once.

alter table public.set_logs add column if not exists added boolean not null default false;

drop policy if exists "programmes: self-guided client writes own" on public.programmes;
drop policy if exists "programmes: client writes own" on public.programmes;
create policy "programmes: client writes own" on public.programmes for insert
  with check (client_id = auth.uid() and client_made and not is_live and public.can_add());

drop policy if exists "workouts: self-guided client inserts own" on public.workouts;
drop policy if exists "workouts: client inserts own" on public.workouts;
create policy "workouts: client inserts own" on public.workouts for insert
  with check (client_id = auth.uid() and public.own_programme(programme_id) and public.can_add());

drop policy if exists "workout exercises: self-guided client inserts own" on public.workout_exercises;
drop policy if exists "workout exercises: client inserts own" on public.workout_exercises;
create policy "workout exercises: client inserts own" on public.workout_exercises for insert
  with check (client_id = auth.uid() and public.own_workout(workout_id) and public.can_add());
