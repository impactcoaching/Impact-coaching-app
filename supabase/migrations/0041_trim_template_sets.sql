-- Adam, 1 Dec 2026: no more than 15 working sets in a workout, about 12 on average. Abs sets don't count.
-- Trims every training template in place (so any edits Adam has made to them are kept):
--   1. Takes a set off the exercise with the most working sets (the later one on a tie), never below 2,
--      until the session is at 12 working sets (14 for a session with 6 or more exercises).
--   2. If it's still over 15 with everything at 2 sets, drops the last exercises (never the first, never abs).
-- Clients already on a programme keep theirs as it is. Safe to run more than once.

create or replace function pg_temp.is_abs(n text) returns boolean language sql stable as $$
  select n ~* '(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)'
      or exists (select 1 from public.exercises e where lower(e.name) = lower(n) and e.muscle = 'Core');
$$;

create or replace function pg_temp.trim_workout(w jsonb) returns jsonb language plpgsql as $$
declare
  ex jsonb[];
  i int;
  best int;
  best_sets int;
  total int;
  others int;
  target int;
  nxt jsonb;
begin
  select coalesce(array_agg(e order by ord), '{}') into ex from jsonb_array_elements(w -> 'exercises') with ordinality as t(e, ord);
  if array_length(ex, 1) is null then return w; end if;

  others := 0;
  for i in 1 .. array_length(ex, 1) loop
    if not pg_temp.is_abs(ex[i] ->> 'exercise') then others := others + 1; end if;
  end loop;
  target := case when others >= 6 then 14 else 12 end;

  loop
    total := 0; best := null; best_sets := 2;
    for i in 1 .. array_length(ex, 1) loop
      if not pg_temp.is_abs(ex[i] ->> 'exercise') then
        total := total + coalesce((ex[i] ->> 'work_sets')::int, 0);
        if coalesce((ex[i] ->> 'work_sets')::int, 0) >= best_sets and coalesce((ex[i] ->> 'work_sets')::int, 0) > 2 then
          best := i; best_sets := (ex[i] ->> 'work_sets')::int;
        end if;
      end if;
    end loop;
    exit when total <= target or best is null;
    ex[best] := jsonb_set(ex[best], '{work_sets}', to_jsonb(best_sets - 1));
  end loop;

  loop
    total := 0; best := null;
    for i in 1 .. array_length(ex, 1) loop
      if not pg_temp.is_abs(ex[i] ->> 'exercise') then
        total := total + coalesce((ex[i] ->> 'work_sets')::int, 0);
        if i > 1 then best := i; end if;
      end if;
    end loop;
    exit when total <= 15 or best is null;
    -- Keep a superset whole: if the next exercise was linked to this one, it stands on its own now.
    if best < array_length(ex, 1) and coalesce((ex[best + 1] ->> 'linked_to_previous')::boolean, false)
       and not coalesce((ex[best] ->> 'linked_to_previous')::boolean, false) then
      ex[best + 1] := jsonb_set(ex[best + 1], '{linked_to_previous}', 'false'::jsonb);
    end if;
    ex := ex[1 : best - 1] || ex[best + 1 :];
  end loop;

  return jsonb_set(w, '{exercises}', to_jsonb(ex));
end $$;

update public.templates t
set body = jsonb_set(t.body, '{workouts}', (
  select coalesce(jsonb_agg(pg_temp.trim_workout(w) order by ord), '[]'::jsonb)
  from jsonb_array_elements(t.body -> 'workouts') with ordinality as x(w, ord)
))
where t.kind = 'training' and jsonb_typeof(t.body -> 'workouts') = 'array';

-- Check: the most working sets left in any template workout (should be 15 or fewer).
select max(s) as most_working_sets, round(avg(s), 1) as average_working_sets from (
  select (select coalesce(sum((e ->> 'work_sets')::int), 0) from jsonb_array_elements(w -> 'exercises') e
          where not pg_temp.is_abs(e ->> 'exercise')) as s
  from public.templates t, jsonb_array_elements(t.body -> 'workouts') w
  where t.kind = 'training'
) x;
