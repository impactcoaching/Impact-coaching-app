-- Clients can add an exercise that isn't in the library (e.g. a machine at their gym).
--
--   * exercises.owner_id: null = Adam's library, for everyone. Otherwise the client who made it:
--     only they and Adam can see it. Adam can share one with everyone from the Library.
--   * Clients can add their own (not while a trial is over or a self-guided account is unpaid),
--     and edit or delete their own. Adam's library stays coach-only to change.
-- Run after 0062. Safe to run more than once.

alter table public.exercises add column if not exists owner_id uuid references public.profiles (id) on delete cascade;
create index if not exists exercises_owner on public.exercises (owner_id);

drop policy if exists "exercises: anyone signed in can read" on public.exercises;
drop policy if exists "exercises: library, own or coach reads" on public.exercises;
create policy "exercises: library, own or coach reads" on public.exercises for select
  using (owner_id is null or owner_id = auth.uid() or public.is_coach());

drop policy if exists "exercises: client adds own" on public.exercises;
create policy "exercises: client adds own" on public.exercises for insert
  with check (owner_id = auth.uid() and public.can_add());

drop policy if exists "exercises: client updates own" on public.exercises;
create policy "exercises: client updates own" on public.exercises for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "exercises: client deletes own" on public.exercises;
create policy "exercises: client deletes own" on public.exercises for delete
  using (owner_id = auth.uid());

-- The coach still writes the library through the 0004 policies ("coach writes", "coach updates", "coach deletes").
