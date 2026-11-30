-- Self-guided clients can build and save their own workouts and their own meal days.
-- Adam's plan stays as it is and is the starting point; coached and trial clients can't write plans.
--
--   * programmes.client_made: the client's own "My workouts" programme. It is never is_live, so every screen that
--     reads "the live programme" keeps showing Adam's.
--   * workouts.draft: an empty workout started on the day. Saved as a workout at the end, or deleted.
--   * day_types.client_made + based_on: the client's own day inside their live nutrition plan. Its calories and
--     macros always come from the day of Adam's it's based on (a trigger copies them), so the fortnightly review
--     still sets the targets. Water and sodium are never client-set.
-- Run after 0039_self_guided.sql.

alter table public.programmes add column if not exists client_made boolean not null default false;
alter table public.workouts add column if not exists draft boolean not null default false;
alter table public.day_types add column if not exists client_made boolean not null default false;
alter table public.day_types add column if not exists based_on uuid references public.day_types (id) on delete set null;

create or replace function public.is_self_guided() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status::text = 'self_guided');
$$;
grant execute on function public.is_self_guided() to authenticated;

-- ---------- training ----------
drop policy if exists "programmes: client reads own live, coach reads all" on public.programmes;
create policy "programmes: client reads own live, coach reads all" on public.programmes for select
  using (public.is_coach() or (client_id = auth.uid() and (is_live or client_made)));
drop policy if exists "programmes: self-guided client writes own" on public.programmes;
create policy "programmes: self-guided client writes own" on public.programmes for insert
  with check (client_id = auth.uid() and client_made and not is_live and public.is_self_guided() and public.can_add());
drop policy if exists "programmes: self-guided client updates own" on public.programmes;
create policy "programmes: self-guided client updates own" on public.programmes for update
  using (client_id = auth.uid() and client_made) with check (client_id = auth.uid() and client_made and not is_live);

create or replace function public.own_programme(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.programmes p where p.id = pid and p.client_id = auth.uid() and p.client_made);
$$;
grant execute on function public.own_programme(uuid) to authenticated;

drop policy if exists "workouts: client reads own live, coach reads all" on public.workouts;
create policy "workouts: client reads own live, coach reads all" on public.workouts for select
  using (public.is_coach() or (client_id = auth.uid() and exists (
    select 1 from public.programmes p where p.id = programme_id and (p.is_live or p.client_made))));
drop policy if exists "workouts: self-guided client inserts own" on public.workouts;
create policy "workouts: self-guided client inserts own" on public.workouts for insert
  with check (client_id = auth.uid() and public.own_programme(programme_id) and public.is_self_guided() and public.can_add());
drop policy if exists "workouts: self-guided client updates own" on public.workouts;
create policy "workouts: self-guided client updates own" on public.workouts for update
  using (client_id = auth.uid() and public.own_programme(programme_id)) with check (client_id = auth.uid() and public.own_programme(programme_id));
drop policy if exists "workouts: self-guided client deletes own" on public.workouts;
create policy "workouts: self-guided client deletes own" on public.workouts for delete
  using (client_id = auth.uid() and public.own_programme(programme_id));

create or replace function public.own_workout(wid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workouts w join public.programmes p on p.id = w.programme_id
                 where w.id = wid and p.client_id = auth.uid() and p.client_made);
$$;
grant execute on function public.own_workout(uuid) to authenticated;

drop policy if exists "workout exercises: client reads own live, coach reads all" on public.workout_exercises;
create policy "workout exercises: client reads own live, coach reads all" on public.workout_exercises for select
  using (public.is_coach() or (client_id = auth.uid() and exists (
    select 1 from public.workouts w join public.programmes p on p.id = w.programme_id where w.id = workout_id and (p.is_live or p.client_made))));
drop policy if exists "workout exercises: self-guided client inserts own" on public.workout_exercises;
create policy "workout exercises: self-guided client inserts own" on public.workout_exercises for insert
  with check (client_id = auth.uid() and public.own_workout(workout_id) and public.is_self_guided() and public.can_add());
drop policy if exists "workout exercises: self-guided client updates own" on public.workout_exercises;
create policy "workout exercises: self-guided client updates own" on public.workout_exercises for update
  using (client_id = auth.uid() and public.own_workout(workout_id)) with check (client_id = auth.uid() and public.own_workout(workout_id));
drop policy if exists "workout exercises: self-guided client deletes own" on public.workout_exercises;
create policy "workout exercises: self-guided client deletes own" on public.workout_exercises for delete
  using (client_id = auth.uid() and public.own_workout(workout_id));

-- ---------- nutrition ----------
create or replace function public.own_live_plan(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.nutrition_plans p where p.id = pid and p.client_id = auth.uid() and p.is_live);
$$;
grant execute on function public.own_live_plan(uuid) to authenticated;

drop policy if exists "day types: self-guided client inserts own" on public.day_types;
create policy "day types: self-guided client inserts own" on public.day_types for insert
  with check (client_id = auth.uid() and client_made and public.own_live_plan(plan_id) and public.is_self_guided() and public.can_add());
drop policy if exists "day types: self-guided client updates own" on public.day_types;
create policy "day types: self-guided client updates own" on public.day_types for update
  using (client_id = auth.uid() and client_made) with check (client_id = auth.uid() and client_made and public.own_live_plan(plan_id));
drop policy if exists "day types: self-guided client deletes own" on public.day_types;
create policy "day types: self-guided client deletes own" on public.day_types for delete
  using (client_id = auth.uid() and client_made);

-- A client's own day takes its targets from Adam's day it's based on. Water and sodium are coach-set only.
create or replace function public.own_day_targets() returns trigger
language plpgsql security definer set search_path = public as $$
declare b public.day_types;
begin
  if new.client_made and auth.uid() is not null and auth.uid() = new.client_id and not public.is_coach() then
    select * into b from public.day_types
      where id = new.based_on and plan_id = new.plan_id and client_id = new.client_id and not client_made;
    if not found then
      raise exception 'An own day needs one of the plan''s days to take its targets from' using errcode = '23514';
    end if;
    new.kcal := b.kcal; new.protein_g := b.protein_g; new.carbs_g := b.carbs_g; new.fat_g := b.fat_g; new.fibre_g := b.fibre_g;
    new.palms := b.palms; new.fists := b.fists; new.cupped := b.cupped; new.thumbs := b.thumbs;
    new.sodium_mg := null; new.water_ml := null; new.week := null; new.weekdays := '{}';
  end if;
  return new;
end $$;
drop trigger if exists day_types_own_targets on public.day_types;
create trigger day_types_own_targets before insert or update on public.day_types
  for each row execute function public.own_day_targets();

create or replace function public.own_day(did uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.day_types d where d.id = did and d.client_id = auth.uid() and d.client_made);
$$;
grant execute on function public.own_day(uuid) to authenticated;

drop policy if exists "plan meals: self-guided client inserts own" on public.plan_meals;
create policy "plan meals: self-guided client inserts own" on public.plan_meals for insert
  with check (client_id = auth.uid() and public.own_day(day_type_id) and public.is_self_guided() and public.can_add());
drop policy if exists "plan meals: self-guided client updates own" on public.plan_meals;
create policy "plan meals: self-guided client updates own" on public.plan_meals for update
  using (client_id = auth.uid() and public.own_day(day_type_id)) with check (client_id = auth.uid() and public.own_day(day_type_id));
drop policy if exists "plan meals: self-guided client deletes own" on public.plan_meals;
create policy "plan meals: self-guided client deletes own" on public.plan_meals for delete
  using (client_id = auth.uid() and public.own_day(day_type_id));

create or replace function public.own_meal(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plan_meals m join public.day_types d on d.id = m.day_type_id
                 where m.id = mid and d.client_id = auth.uid() and d.client_made);
$$;
grant execute on function public.own_meal(uuid) to authenticated;

drop policy if exists "plan meal items: self-guided client inserts own" on public.plan_meal_items;
create policy "plan meal items: self-guided client inserts own" on public.plan_meal_items for insert
  with check (client_id = auth.uid() and public.own_meal(meal_id) and public.is_self_guided() and public.can_add());
drop policy if exists "plan meal items: self-guided client updates own" on public.plan_meal_items;
create policy "plan meal items: self-guided client updates own" on public.plan_meal_items for update
  using (client_id = auth.uid() and public.own_meal(meal_id)) with check (client_id = auth.uid() and public.own_meal(meal_id));
drop policy if exists "plan meal items: self-guided client deletes own" on public.plan_meal_items;
create policy "plan meal items: self-guided client deletes own" on public.plan_meal_items for delete
  using (client_id = auth.uid() and public.own_meal(meal_id));

-- The client needs to delete the empty workout they chose not to keep; programmes stay (one per client).
grant insert, update, delete on public.programmes, public.workouts, public.workout_exercises,
  public.day_types, public.plan_meals, public.plan_meal_items to authenticated;
