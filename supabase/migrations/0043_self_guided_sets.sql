-- Auto-given programmes never have a workout with more than 15 working sets (Adam, 1 Dec 2026). Abs sets don't count.
-- 0041 trims the templates, but assign_trial adds a set to each exercise for the body areas a client picks, which
-- can take a session back over. So this trims programmes already given to self-guided and trial clients, and the
-- app calls trim_my_programme() after start_self_guided() / start_trial(), and coach_trim_programme() after
-- "Give plans now". Programmes Adam writes himself for coached clients are never touched.
-- Same rules as 0041: take a set off the biggest exercise (never below 2) down to 12 (14 for 6+ exercises),
-- then if still over 15, drop the last exercises (never the first, never abs). Safe to run more than once.

create or replace function public.trim_workout_sets(wid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  others int;
  target int;
  total int;
  r record;
begin
  select count(*) filter (where not (e.muscle = 'Core' or e.name ~* '(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)'))
    into others
    from workout_exercises we join exercises e on e.id = we.exercise_id where we.workout_id = wid;
  target := case when others >= 6 then 14 else 12 end;

  loop
    select coalesce(sum(we.work_sets), 0) into total
      from workout_exercises we join exercises e on e.id = we.exercise_id
      where we.workout_id = wid and not (e.muscle = 'Core' or e.name ~* '(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)');
    exit when total <= target;
    select we.id into r
      from workout_exercises we join exercises e on e.id = we.exercise_id
      where we.workout_id = wid and we.work_sets > 2
        and not (e.muscle = 'Core' or e.name ~* '(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)')
      order by we.work_sets desc, we.position desc limit 1;
    exit when not found;
    update workout_exercises set work_sets = work_sets - 1 where id = r.id;
  end loop;

  loop
    select coalesce(sum(we.work_sets), 0) into total
      from workout_exercises we join exercises e on e.id = we.exercise_id
      where we.workout_id = wid and not (e.muscle = 'Core' or e.name ~* '(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)');
    exit when total <= 15;
    select we.id, we.position, we.linked_to_previous into r
      from workout_exercises we join exercises e on e.id = we.exercise_id
      where we.workout_id = wid
        and not (e.muscle = 'Core' or e.name ~* '(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)')
        and we.position > (select min(position) from workout_exercises where workout_id = wid)
      order by we.position desc limit 1;
    exit when not found;
    -- Keep a superset whole: if the next exercise was linked to this one, it stands on its own now.
    if not r.linked_to_previous then
      update workout_exercises set linked_to_previous = false
        where id = (select id from workout_exercises where workout_id = wid and position > r.position order by position limit 1);
    end if;
    delete from workout_exercises where id = r.id;
  end loop;
end $$;
revoke all on function public.trim_workout_sets(uuid) from public, anon, authenticated;

-- A self-guided or trial client's auto-given live programme. Self-guided clients' own workouts are capped in the app.
create or replace function public.trim_given_programme(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w record;
begin
  if not exists (select 1 from profiles where id = cid and status::text in ('self_guided', 'trial')) then return; end if;
  for w in select wk.id from workouts wk join programmes p on p.id = wk.programme_id
           where p.client_id = cid and p.is_live and p.template_name is not null and not coalesce(p.client_made, false) loop
    perform public.trim_workout_sets(w.id);
  end loop;
end $$;
revoke all on function public.trim_given_programme(uuid) from public, anon, authenticated;

create or replace function public.trim_my_programme() returns void
language sql security definer set search_path = public as $$ select public.trim_given_programme(auth.uid()); $$;
grant execute on function public.trim_my_programme() to authenticated;

create or replace function public.coach_trim_programme(client uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.is_coach() then perform public.trim_given_programme(client); end if;
end $$;
grant execute on function public.coach_trim_programme(uuid) to authenticated;

-- Everyone already on self-guided or a trial.
do $$
declare c record;
begin
  for c in select id from profiles where status::text in ('self_guided', 'trial') loop
    perform public.trim_given_programme(c.id);
  end loop;
end $$;
