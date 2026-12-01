-- 0055: split "Arms" into Biceps, Triceps and Forearms (Adam, 2 Dec 2026 NZ).
-- 1. Every exercise filed under Arms moves: wrist curls to Forearms, other curls to Biceps, the rest
--    (pushdowns, extensions, skull crushers, dips, close-grip presses, kickbacks) to Triceps.
--    Covers Library exercises and any Adam or clients added themselves.
-- 2. A client who picks "Arms" as a focus area at sign-up still gets the extra set on all three,
--    plus the Arm blaster, as before. The auto-assign, trim and "shorter sessions" functions are
--    patched in place, so this works whichever of 0027 to 0046 were last run.
-- Safe to run more than once.

update public.exercises set muscle = case
    when name ~* 'wrist curl' then 'Forearms'
    when name ~* 'curl' then 'Biceps'
    else 'Triceps'
  end
where muscle = 'Arms';

do $$
declare
  f record;
  def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosrc like '%array[''Arms'']%'
  loop
    def := pg_get_functiondef(f.oid);
    def := replace(def, 'array[''Arms'']', 'array[''Arms'', ''Biceps'', ''Triceps'', ''Forearms'']');
    execute def;
  end loop;
end $$;
