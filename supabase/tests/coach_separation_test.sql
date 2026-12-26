-- Leak test for 0078: two coach businesses, A and B. Coach B must never see, change or delete
-- anything of coach A's clients, and A's clients must never see B's things. Fails loudly if they can.
--
-- Runs on a TEST copy of the database only (it adds fake people and rows, inside a transaction
-- that is rolled back at the end). Never run it on the live database.
--   psql "$TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/coach_separation_test.sql

begin;

-- Fake people: coach A heads the existing business (or a new one), coach B a second business.
create temp table t_ids (k text primary key, id uuid);
grant select on t_ids to authenticated;
insert into t_ids values
  ('coach_a', coalesce((select id from public.coaches where is_owner), gen_random_uuid())),
  ('coach_b', gen_random_uuid()), ('client_a', gen_random_uuid()), ('client_b', gen_random_uuid());
create function pg_temp.id(k text) returns uuid language sql stable as $$ select id from t_ids where t_ids.k = $1 $$;

insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.id('coach_a'), 'leak-coach-a@example.com', '{}' where not exists (select 1 from auth.users where id = pg_temp.id('coach_a'));
update public.profiles set role = 'coach', status = 'active' where id = pg_temp.id('coach_a');
insert into public.coaches (id, name, is_owner) select pg_temp.id('coach_a'), 'A', not exists (select 1 from public.coaches where is_owner)
  on conflict (id) do nothing;
update public.profiles set coach_id = pg_temp.id('coach_a') where id = pg_temp.id('coach_a');

insert into auth.users (id, email) values (pg_temp.id('coach_b'), 'leak-coach-b@example.com');
insert into public.coaches (id, name) values (pg_temp.id('coach_b'), 'B');
update public.profiles set role = 'coach', status = 'active', coach_id = pg_temp.id('coach_b') where id = pg_temp.id('coach_b');

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('client_a'), 'leak-client-a@example.com', jsonb_build_object('full_name', 'Client A', 'coach_id', pg_temp.id('coach_a'))),
  (pg_temp.id('client_b'), 'leak-client-b@example.com', jsonb_build_object('full_name', 'Client B', 'coach_id', pg_temp.id('coach_b')));
update public.profiles set status = 'active' where id in (pg_temp.id('client_a'), pg_temp.id('client_b'));

do $$
begin
  if (select coach_id from public.profiles where id = pg_temp.id('client_b')) is distinct from pg_temp.id('coach_b') then
    raise exception 'FAIL: a new client did not join the coach named at sign-up';
  end if;
  if (select coach_id from public.profiles where id = pg_temp.id('client_a')) is distinct from pg_temp.id('coach_a') then
    raise exception 'FAIL: client A is not in business A';
  end if;
end $$;

-- One row for each client in every table keyed by a client, filled in generically.
create function pg_temp.fill(t text, cid uuid) returns boolean language plpgsql as $$
declare
  c record;
  cols text[] := array['client_id'];
  vals text[] := array[quote_literal(cid)];
  v text;
begin
  for c in
    select a.attname, format_type(a.atttypid, a.atttypmod) as typ, a.atttypid,
           (select confrelid::regclass::text from pg_constraint k
             where k.conrelid = a.attrelid and k.contype = 'f' and a.attnum = any (k.conkey) and array_length(k.conkey, 1) = 1 limit 1) as ref,
           (select pg_get_constraintdef(k.oid) from pg_constraint k
             where k.conrelid = a.attrelid and k.contype = 'c' and a.attnum = any (k.conkey) limit 1) as chk
    from pg_attribute a
    where a.attrelid = ('public.' || t)::regclass and a.attnum > 0 and not a.attisdropped
      and a.attname <> 'client_id' and a.attnotnull and not a.atthasdef and a.attidentity = '' and a.attgenerated = ''
  loop
    if c.ref is not null then
      execute format('select quote_literal(id) from %s %s limit 1', c.ref,
        case when exists (select 1 from information_schema.columns where table_schema || '.' || table_name in (c.ref, 'public.' || c.ref) and column_name = 'client_id')
             then format('where client_id = %L', cid) else '' end) into v;
      if v is null then return false; end if;
    elsif c.chk ~ 'ANY \(ARRAY\[' then
      v := substring(c.chk from 'ARRAY\[''([^'']*)''');
      v := quote_literal(v);
    elsif exists (select 1 from pg_enum where enumtypid = c.atttypid) then
      v := quote_literal((select enumlabel from pg_enum where enumtypid = c.atttypid order by enumsortorder limit 1));
    else
      v := case
        when c.typ like 'text%' or c.typ like 'character%' then '''x'''
        when c.typ in ('integer', 'smallint', 'bigint', 'numeric', 'real', 'double precision') or c.typ like 'numeric%' then '1'
        when c.typ = 'boolean' then 'false'
        when c.typ = 'date' then 'current_date'
        when c.typ like 'timestamp%' then 'now()'
        when c.typ = 'uuid' then 'gen_random_uuid()'
        when c.typ like 'jsonb%' or c.typ like 'json%' then '''{}'''
        when c.typ like '%[]' then '''{}'''
        else null end;
      if v is null then return false; end if;
    end if;
    cols := cols || quote_ident(c.attname);
    vals := vals || v;
  end loop;
  begin
    execute format('insert into public.%I (%s) values (%s)', t, array_to_string(cols, ','), array_to_string(vals, ','));
  exception when others then
    return false;
  end;
  return true;
end $$;

create temp table t_tables as
  select c.table_name::text as t, false as filled
  from information_schema.columns c join pg_tables p on p.schemaname = 'public' and p.tablename = c.table_name
  where c.table_schema = 'public' and c.column_name = 'client_id';
grant select on t_tables to authenticated;

do $$
declare
  r record;
  pass int;
  ok boolean;
begin
  set local impact.trial_start = 'on';
  for pass in 1..6 loop
    for r in select t from t_tables where not filled order by t loop
      ok := pg_temp.fill(r.t, pg_temp.id('client_a')) and pg_temp.fill(r.t, pg_temp.id('client_b'));
      if ok then update t_tables set filled = true where t = r.t; end if;
    end loop;
  end loop;
end $$;

-- Rows the generic filler can't build (check rules, parents owned by a coach).
insert into public.messages (client_id, sender_id, body)
  select pg_temp.id(k), pg_temp.id(k), 'leak test' from unnest(array['client_a', 'client_b']) k;
insert into public.weight_logs (client_id, log_date, weight_kg)
  select pg_temp.id(k), current_date, 70 from unnest(array['client_a', 'client_b']) k;
insert into public.saved_meals (client_id, name, items)
  select pg_temp.id(k), 'Leak', '[{}]' from unnest(array['client_a', 'client_b']) k;
update t_tables set filled = true where t in ('messages', 'weight_logs', 'saved_meals');

-- Coach-owned rows for each business.
insert into public.vault_folders (title, share, coach_id) values ('A vault', 'everyone', pg_temp.id('coach_a')), ('B vault', 'everyone', pg_temp.id('coach_b'));
insert into public.recipes (title, share, coach_id) values ('A recipe', 'everyone', pg_temp.id('coach_a')), ('B recipe', 'everyone', pg_temp.id('coach_b'));
-- A client's own recipe (0093): private to client A and coach A.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'recipes' and column_name = 'owner_id') then
    execute format('insert into public.recipes (title, share, coach_id, owner_id) values (%L, %L, %L, %L)', 'A own recipe', 'nobody', pg_temp.id('coach_a'), pg_temp.id('client_a'));
  end if;
end $$;
insert into public.chat_groups (name, coach_id) values ('A group', pg_temp.id('coach_a')), ('B group', pg_temp.id('coach_b'));
insert into public.coach_settings (coach_id, features) values (pg_temp.id('coach_a'), '{}'), (pg_temp.id('coach_b'), '{}') on conflict (coach_id) do nothing;
insert into public.exercises (name, muscle, equipment, coach_id) values ('B only move', 'Chest', '{Barbell}', pg_temp.id('coach_b'));
insert into public.coach_tasks (coach_id, title) values (pg_temp.id('coach_a'), 'A task'), (pg_temp.id('coach_b'), 'B task');
insert into public.coach_tasks (coach_id, client_id, title) values (pg_temp.id('coach_a'), pg_temp.id('client_a'), 'A client task'), (pg_temp.id('coach_b'), pg_temp.id('client_b'), 'B client task');
insert into public.vault_folder_clients (folder_id, client_id)
  select f.id, pg_temp.id(case when f.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end) from public.vault_folders f where f.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
insert into public.recipe_clients (recipe_id, client_id)
  select r.id, pg_temp.id(case when r.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end) from public.recipes r where r.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
insert into public.recipe_favourites (recipe_id, client_id)
  select r.id, pg_temp.id(case when r.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end) from public.recipes r where r.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
insert into public.chat_group_members (group_id, client_id)
  select g.id, pg_temp.id(case when g.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end) from public.chat_groups g where g.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
insert into public.meal_options (meal_id, client_id, option_no, name)
  select (select m.id from public.plan_meals m where m.client_id = pg_temp.id(k) limit 1), pg_temp.id(k), 2, 'Leak'
  from unnest(array['client_a', 'client_b']) k where exists (select 1 from public.plan_meals m where m.client_id = pg_temp.id(k));
update t_tables set filled = true where t in ('coach_tasks', 'vault_folder_clients', 'recipe_clients', 'recipe_favourites', 'chat_group_members')
  or (t = 'meal_options' and exists (select 1 from public.meal_options where client_id = pg_temp.id('client_a')));
-- Custom forms (0088): a form per business, sent to, repeating for and in the check-in of its own client.
do $$
begin
  if to_regclass('public.forms') is null then return; end if;
  insert into public.forms (title, coach_id, questions) values ('A form', pg_temp.id('coach_a'), '[{"id":"q1abcd","type":"short","label":"Q"}]'), ('B form', pg_temp.id('coach_b'), '[{"id":"q1abcd","type":"short","label":"Q"}]');
  insert into public.form_sends (coach_id, client_id, form_id, title, questions)
    select f.coach_id, pg_temp.id(case when f.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end), f.id, f.title, f.questions from public.forms f where f.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
  insert into public.form_repeats (coach_id, client_id, form_id, every_weeks, next_on)
    select f.coach_id, pg_temp.id(case when f.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end), f.id, 4, current_date from public.forms f where f.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
  insert into public.form_checkin_clients (coach_id, client_id, form_id)
    select f.coach_id, pg_temp.id(case when f.coach_id = pg_temp.id('coach_a') then 'client_a' else 'client_b' end), f.id from public.forms f where f.coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
  update t_tables set filled = true where t in ('form_sends', 'form_repeats', 'form_checkin_clients');
end $$;
-- Leads (0096): a lead with a note per business.
do $$
begin
  if to_regclass('public.leads') is null then return; end if;
  insert into public.leads (name, coach_id) values ('A lead', pg_temp.id('coach_a')), ('B lead', pg_temp.id('coach_b'));
  insert into public.lead_notes (lead_id, coach_id, body)
    select id, coach_id, 'note' from public.leads where coach_id in (pg_temp.id('coach_a'), pg_temp.id('coach_b'));
end $$;

insert into storage.objects (bucket_id, name)
  select b, pg_temp.id('client_a') || '/leak.jpg' from unnest(array['set-videos', 'menu-photos', 'progress-photos', 'checkin-replies', 'message-files', 'form-photos']) b;

create temp table t_results (what text, n bigint);
grant all on t_results to authenticated;

-- Run a check as one person.
create function pg_temp.as_user(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.id(who)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(who), 'aal', 'aal2')::text, true);
  set local role authenticated;
end $$;

-- As coach B: none of client A's rows in any table, and nothing changes or deletes.
do $$
declare
  r record;
  n bigint;
  fails text := '';
  seen int := 0;
begin
  perform pg_temp.as_user('coach_b');
  for r in select t from t_tables where filled loop
    seen := seen + 1;
    execute format('select count(*) from public.%I where client_id = %L', r.t, pg_temp.id('client_a')) into n;
    if n > 0 then fails := fails || r.t || ' (reads) '; end if;
    execute format('with u as (update public.%I set client_id = client_id where client_id = %L returning 1) select count(*) from u', r.t, pg_temp.id('client_a')) into n;
    if n > 0 then fails := fails || r.t || ' (changes) '; end if;
    execute format('with d as (delete from public.%I where client_id = %L returning 1) select count(*) from d', r.t, pg_temp.id('client_a')) into n;
    if n > 0 then fails := fails || r.t || ' (deletes) '; end if;
  end loop;
  if (select count(*) from public.profiles where id = pg_temp.id('client_a')) > 0 then fails := fails || 'profiles '; end if;
  if (select count(*) from storage.objects where name like pg_temp.id('client_a') || '/%') > 0 then fails := fails || 'files '; end if;
  if (select count(*) from public.vault_folders where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'vault '; end if;
  if (select count(*) from public.recipes where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'recipes '; end if;
  if (select count(*) from public.chat_groups where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'groups '; end if;
  if (select count(*) from public.coach_settings where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'coach_settings '; end if;
  if (select count(*) from public.coach_tasks where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'coach_tasks '; end if;
  if (select count(*) from public.templates where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'templates '; end if;
  if to_regclass('public.plan_imports') is not null then
    execute format('select count(*) from public.plan_imports where coach_id = %L', pg_temp.id('coach_a')) into n;
    if n > 0 then fails := fails || 'plan_imports '; end if;
  end if;
  if (select count(*) from public.packages where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'packages '; end if;
  if (select count(*) from public.coaches where id = pg_temp.id('coach_a')) > 0 then fails := fails || 'coaches '; end if;
  if to_regclass('public.coach_stripe') is not null then
    execute format('select count(*) from public.coach_stripe where coach_id = %L', pg_temp.id('coach_a')) into n;
    if n > 0 then fails := fails || 'coach_stripe '; end if;
    begin
      execute format('insert into public.coach_stripe (coach_id, account_id) values (%L, %L)', pg_temp.id('coach_b'), 'acct_leaktest');
      fails := fails || 'coach_stripe (adds own) ';
    exception when others then null;
    end;
  end if;
  if to_regclass('public.forms') is not null then
    execute format('select count(*) from public.forms where coach_id = %L', pg_temp.id('coach_a')) into n;
    if n > 0 then fails := fails || 'forms '; end if;
    begin
      execute format('insert into public.form_sends (coach_id, client_id, title, questions) values (%L, %L, %L, %L)', pg_temp.id('coach_b'), pg_temp.id('client_a'), 'x', '[]');
      fails := fails || 'form_sends (adds) ';
    exception when others then null;
    end;
  end if;
  if to_regclass('public.leads') is not null then
    if (select count(*) from public.leads) <> 1 or (select count(*) from public.lead_notes) <> 1 then fails := fails || 'leads (reads, or own hidden) '; end if;
    update public.leads set name = 'changed' where coach_id = pg_temp.id('coach_a');
    if found then fails := fails || 'leads (changes) '; end if;
    delete from public.lead_notes where coach_id = pg_temp.id('coach_a');
    if found then fails := fails || 'lead_notes (deletes) '; end if;
    delete from public.leads where coach_id = pg_temp.id('coach_a');
    if found then fails := fails || 'leads (deletes) '; end if;
    begin
      insert into public.leads (name, coach_id) values ('x', pg_temp.id('coach_a'));
      fails := fails || 'leads (adds) ';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.leads set coach_id = pg_temp.id('coach_a') where coach_id = pg_temp.id('coach_b');
      fails := fails || 'leads (hands over) ';
    exception when insufficient_privilege then null;
    end;
  end if;
  begin
    perform public.delete_client(pg_temp.id('client_a'));
    fails := fails || 'delete_client ';
  exception when others then null;
  end;
  begin
    insert into public.messages (client_id, sender_id, body) values (pg_temp.id('client_a'), pg_temp.id('coach_b'), 'hi');
    fails := fails || 'messages (sends) ';
  exception when others then null;
  end;
  begin
    insert into public.coach_tasks (coach_id, client_id, title) values (pg_temp.id('coach_b'), pg_temp.id('client_a'), 'x');
    fails := fails || 'coach_tasks (adds) ';
  exception when others then null;
  end;
  begin
    update public.exercises set name = name where owner_id is null and coach_id is null;
    if found then fails := fails || 'shared exercises (changes) '; end if;
  exception when others then null;
  end;
  insert into t_results values ('coach B tables checked', seen);
  reset role;
  if fails <> '' then raise exception 'FAIL: coach B can reach coach A''s data: %', fails; end if;
end $$;

-- As client B: nothing of business A's.
do $$
declare
  fails text := '';
  n int;
begin
  perform pg_temp.as_user('client_b');
  if (select count(*) from public.vault_folders where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'vault '; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'recipes' and column_name = 'owner_id') then
    -- Another client's own recipe, and making one in someone else's business.
    execute format('select count(*) from public.recipes where owner_id = %L', pg_temp.id('client_a')) into n;
    if n > 0 then fails := fails || 'own recipes (reads) '; end if;
    begin
      execute format('insert into public.recipes (title, coach_id, owner_id) values (%L, %L, %L)', 'x', pg_temp.id('coach_a'), pg_temp.id('client_b'));
      fails := fails || 'own recipes (adds to another business) ';
    exception when others then null;
    end;
  end if;
  if (select count(*) from public.recipes where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'recipes '; end if;
  if (select count(*) from public.coach_settings where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'coach_settings '; end if;
  if (select count(*) from public.profiles where id <> pg_temp.id('client_b')) > 0 then fails := fails || 'profiles '; end if;
  if (select count(*) from public.messages where client_id <> pg_temp.id('client_b')) > 0 then fails := fails || 'messages '; end if;
  if to_regclass('public.forms') is not null then
    if (select count(*) from public.forms where coach_id = pg_temp.id('coach_a')) > 0 then fails := fails || 'forms '; end if;
    if (select count(*) from public.form_sends where client_id <> pg_temp.id('client_b')) > 0 then fails := fails || 'form_sends '; end if;
    -- Answering someone else's form does nothing.
    if public.save_form_answers((select id from public.form_sends where client_id = pg_temp.id('client_a') limit 1), '{}', true) then fails := fails || 'save_form_answers '; end if;
    -- Clients can't write sends directly (questions are the coach's).
    begin
      update public.form_sends set title = 'changed' where client_id = pg_temp.id('client_b');
      if found then fails := fails || 'form_sends (client changes) '; end if;
    exception when others then null;
    end;
    -- Their own check-in form: readable.
    if (select count(*) from public.forms where coach_id = pg_temp.id('coach_b')) <> 1 then fails := fails || 'own check-in form hidden '; end if;
  end if;
  -- Leads are never a client's to see, their own coach's included.
  if to_regclass('public.leads') is not null then
    if (select count(*) from public.leads) > 0 or (select count(*) from public.lead_notes) > 0 then fails := fails || 'leads '; end if;
  end if;
  begin
    update public.profiles set coach_id = pg_temp.id('coach_a') where id = pg_temp.id('client_b');
    fails := fails || 'moved own business ';
  exception when others then null;
  end;
  reset role;
  -- client A must not see B's private exercise
  perform pg_temp.as_user('client_a');
  if (select count(*) from public.exercises where coach_id = pg_temp.id('coach_b')) > 0 then fails := fails || 'exercises '; end if;
  reset role;
  if fails <> '' then raise exception 'FAIL: a client can reach the other business: %', fails; end if;
end $$;

-- As coach A: still sees their own client everywhere (nothing over-locked).
do $$
declare
  r record;
  n bigint;
  fails text := '';
begin
  perform pg_temp.as_user('coach_a');
  for r in select t from t_tables where filled loop
    execute format('select count(*) from public.%I where client_id = %L', r.t, pg_temp.id('client_a')) into n;
    if n = 0 then fails := fails || r.t || ' '; end if;
  end loop;
  if (select count(*) from storage.objects where name like pg_temp.id('client_a') || '/%') < 6 then fails := fails || 'files '; end if;
  if (select count(*) from public.vault_folders where coach_id = pg_temp.id('coach_a')) = 0 then fails := fails || 'vault '; end if;
  if (select count(*) from public.coach_settings) <> 1 then fails := fails || 'coach_settings '; end if;
  reset role;
  if fails <> '' then raise exception 'FAIL: coach A lost sight of their own client in: %', fails; end if;
end $$;

select 'Tables with client rows checked: ' || n || ' of ' || (select count(*) from t_tables)
  || '. Not filled (checked by the rule scan in 0078 only): ' || coalesce((select string_agg(t, ', ') from t_tables where not filled), 'none') as result
from t_results;
select 'PASS: coach businesses are kept apart' as result;

rollback;
