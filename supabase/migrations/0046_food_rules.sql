-- Auto-given nutrition plans now respect what people say they don't eat (Adam, 1 Dec 2026 NZ: "I said no avocado and
-- the avocado is in the plan. Also no dairy and it's got Greek yoghurt").
--
-- Every food in Adam's days of an auto-given plan (self-guided and trials) is checked against:
--   * allergies they ticked (client_intake.allergies), and allergy words in "Anything else?" (dairy, lactose, gluten,
--     nuts, peanuts, eggs, fish, shellfish, soya). Foods are matched by their allergen tags and, as a backstop, by name
--     (whey, yoghurt, cheese...), so an untagged food is still caught.
--   * foods they named in "Anything else?" ("no avocado, hate mushrooms").
-- A food that's out is swapped for one from the same group that suits their diet and is safe, with grams that keep its
-- main macro the same (as the app's Swap). With no safe swap it's taken out. Their own days aren't touched.
-- Runs inside trim_given_programme(), so every place that already trims a new plan (sign-up, trials, "Give plans now",
-- Approve self-guided, plan changes) now does this too. Existing self-guided and trial clients are fixed at the end.
-- Also makes sure the server key can write subscriptions (for saving a Stripe subscription).
-- Needs 0030 and 0044. Safe to run more than once.

grant select, insert, update, delete on public.subscriptions, public.sg_plans, public.sg_reviews, public.cardio_plans to service_role;

-- Allergy tags from what someone wrote.
create or replace function public.allergy_words(said text) returns text[]
language sql immutable as $$
  select array(select t from unnest(array[
    case when said ~* '(dairy|\mmilk|cheese|yogh?urt|whey|casein)' then 'dairy' end,
    case when said ~* 'lactose' then 'lactose' end,
    case when said ~* '(gluten|wheat)' then 'gluten' end,
    case when said ~* '(coeliac|celiac)' then 'coeliac' end,
    case when said ~* '(\mtree ?nuts?\M|\mnuts?\M|almond|cashew|walnut|hazelnut|pecan|pistachio)' then 'nuts' end,
    case when said ~* 'peanut' then 'peanuts' end,
    case when said ~* '\meggs?\M' then 'eggs' end,
    case when said ~* '(shellfish|prawn|shrimp|crab|lobster|mussel)' then 'shellfish' end,
    case when said ~* '\m(fish|salmon|tuna|cod)\M' then 'fish' end,
    case when said ~* '(\msoy|soya|tofu|tempeh|edamame)' then 'soya' end]) t where t is not null);
$$;

-- A food's allergens: its tags, plus what its name gives away (in case a food was never tagged).
create or replace function public.food_allergy_tags(name text, tags text[]) returns text[]
language sql immutable as $$
  select array(select distinct t from unnest(coalesce(tags, '{}') || array[
    case when name ~* '(\mmilk|yogh?urt|cheese|whey|casein|butter|cream|skyr|quark|kefir|flat white|latte)'
          and name !~* '(soya|\msoy|oat|almond|coconut|plant|vegan|peanut butter|nut butter|rice milk|cream of rice)' then 'dairy' end,
    case when name ~* '(\mmilk|yogh?urt|cheese|whey|cream|latte|flat white)' and name !~* '(soya|\msoy|oat|almond|coconut|plant|vegan|lactose.free|isolate zero|cream of rice)' then 'lactose' end,
    case when name ~* '(bread|pasta|wheat|couscous|bagel|wrap|tortilla|noodle|cereal|granola|cracker|crumpet|muesli|pitta|biscuit|soy sauce)'
          and name !~* '(gluten.free|rice noodle|corn tortilla)' then 'gluten' end,
    case when name ~* '(almond|cashew|walnut|hazelnut|pecan|pistachio|brazil nut|mixed nuts)' then 'nuts' end,
    case when name ~* 'peanut' then 'peanuts' end,
    case when name ~* '\meggs?\M' then 'eggs' end,
    case when name ~* '(prawn|shrimp|crab|lobster|mussel|scallop)' then 'shellfish' end,
    case when name ~* '(salmon|tuna|\mcod\M|haddock|mackerel|sardine|basa|hake|trout|\mfish)' then 'fish' end,
    case when name ~* '(soya|\msoy|tofu|tempeh|edamame)' then 'soya' end]) t where t is not null);
$$;

-- Is a food one they named? Matched on the main words of its name ("Avocado", "Mushrooms"), not on generic words.
create or replace function public.food_disliked(name text, said text) returns boolean
language sql immutable as $$
  select coalesce(btrim(said), '') <> '' and exists (
    select 1 from regexp_split_to_table(lower(split_part(name, ',', 1)), '[^a-z]+') w
    where length(w) >= 4
      and w not in ('protein', 'powder', 'whole', 'fresh', 'cooked', 'grilled', 'plain', 'light', 'lean', 'white', 'brown', 'mixed',
                    'frozen', 'greek', 'natural', 'semi', 'skimmed', 'full', 'free', 'range', 'reduced', 'unsweetened', 'flavoured',
                    'advanced', 'isolate', 'zero', 'per4m', 'strom', 'typical', 'large', 'small', 'medium', 'tinned', 'dried', 'boiled',
                    'baked', 'roasted', 'steamed', 'breast', 'fillet', 'mince', 'sliced', 'chopped', 'extra', 'virgin', 'spray', 'rolled')
      and lower(said) ~ ('\m' || w || '(e?s)?\M'));
$$;

create or replace function public.apply_food_rules(cid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  i record;
  plan uuid;
  avoid text[];
  said text;
  ok text[];
  it record;
  pick record;
  n int := 0;
  m text;
begin
  select * into i from client_intake where client_id = cid;
  if not found then return 0; end if;
  select id into plan from nutrition_plans where client_id = cid and is_live and template_name is not null order by created_at desc limit 1;
  if plan is null then return 0; end if;
  said := coalesce(i.dietary_needs, '');
  avoid := array(select distinct a from unnest(coalesce(i.allergies, '{}') || public.allergy_words(said)) a);
  -- Lactose-free still rules out dairy foods without a lactose-free version, so treat dairy and lactose alike.
  if 'lactose' = any(avoid) and not 'dairy' = any(avoid) then avoid := avoid || 'dairy'; end if;
  ok := case coalesce(i.eats, 'everything') when 'vegan' then array['vegan'] when 'vegetarian' then array['vegan', 'vegetarian']
          when 'pescatarian' then array['vegan', 'vegetarian', 'pescatarian'] else array['vegan', 'vegetarian', 'pescatarian', 'any'] end;

  for it in
    select pi.id, pi.grams, f.id as food_id, f.name, f.food_group, f.kcal, f.protein_g, f.carbs_g, f.fat_g,
           -- The macro a swap keeps the same (lib/nutrition.ts swapMacro).
           case when f.food_group in ('protein', 'legume', 'dairy', 'shake') then 'p'
                when f.protein_g * 4 >= f.carbs_g * 4 and f.protein_g * 4 >= f.fat_g * 9 then 'p'
                when f.carbs_g * 4 >= f.fat_g * 9 then 'c' else 'f' end as mac
    from plan_meal_items pi join plan_meals pm on pm.id = pi.meal_id join day_types d on d.id = pm.day_type_id join foods f on f.id = pi.food_id
    where d.plan_id = plan and not d.client_made
      and (public.food_allergy_tags(f.name, f.allergens) && avoid or public.food_disliked(f.name, said))
  loop
    m := it.mac;
    select c.id, c.name,
           greatest(5, least(5000, round(case
             when (case m when 'p' then c.protein_g when 'c' then c.carbs_g else c.fat_g end) > 0.5
               then it.grams * (case m when 'p' then it.protein_g when 'c' then it.carbs_g else it.fat_g end) / (case m when 'p' then c.protein_g when 'c' then c.carbs_g else c.fat_g end)
             else it.grams * it.kcal / greatest(1, c.kcal) end / 5) * 5)) as grams
      into pick
      from foods c
      where c.owner_id is null and c.id <> it.food_id and c.food_group is not null and c.food_group <> 'other'
        and coalesce(c.diet, 'any') = any(ok)
        and (c.countries is null or cardinality(c.countries) = 0 or exists (select 1 from profiles p where p.id = cid and p.country = any(c.countries)))
        and not (public.food_allergy_tags(c.name, c.allergens) && avoid)
        and not public.food_disliked(c.name, said)
        and (c.food_group = it.food_group
             or (it.food_group = 'protein' and c.food_group in ('legume', 'dairy'))
             or (it.food_group = 'legume' and c.food_group = 'protein')
             or (it.food_group = 'dairy' and c.food_group in ('protein', 'shake', 'cheese'))
             or (it.food_group = 'cheese' and c.food_group = 'dairy')
             or (it.food_group = 'milk' and c.food_group = 'drink')
             or (it.food_group = 'shake' and c.food_group in ('protein', 'dairy')))
        -- Not something already in that meal.
        and not exists (select 1 from plan_meal_items o where o.meal_id = (select meal_id from plan_meal_items where id = it.id) and o.food_id = c.id)
      -- The same kind of food first (soya yoghurt for Greek yoghurt), then a shake, then other foods of that type.
      order by case when c.food_group = it.food_group then 0 when c.food_group = 'shake' then 1 else 2 end,
               abs(c.kcal * (case m when 'p' then it.protein_g when 'c' then it.carbs_g else it.fat_g end) / nullif(case m when 'p' then c.protein_g when 'c' then c.carbs_g else c.fat_g end, 0) - it.kcal) nulls last,
               c.name
      limit 1;
    if pick.id is not null then
      update plan_meal_items set food_id = pick.id, grams = pick.grams where id = it.id;
    else
      delete from plan_meal_items where id = it.id;
    end if;
    n := n + 1;
    pick := null;
  end loop;
  return n;
end $$;
revoke all on function public.apply_food_rules(uuid) from public, anon, authenticated;

-- 0044's version, now with the food rules too. The app calls this after every auto-given plan.
create or replace function public.trim_given_programme(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  w record;
  keep text[];
  sore text[];
  kit text[];
begin
  if not exists (select 1 from profiles where id = cid and status::text in ('self_guided', 'trial')) then return; end if;
  select array(select mus from unnest(coalesce(i.focus_areas, '{}')) area, unnest(case area
      when 'shoulders' then array['Shoulders'] when 'chest' then array['Chest'] when 'back' then array['Back']
      when 'arms' then array['Arms'] when 'abs' then array['Core'] when 'glutes' then array['Glutes']
      when 'legs' then array['Quads', 'Hamstrings'] when 'calves' then array['Calves']
      else '{}'::text[] end) mus), coalesce(i.injury_areas, '{}')
    into keep, sore from client_intake i where i.client_id = cid;
  select g.equipment into kit from gyms g where g.client_id = cid order by g.is_main desc, g.created_at limit 1;
  for w in select wk.id from workouts wk join programmes p on p.id = wk.programme_id
           where p.client_id = cid and p.is_live and p.template_name is not null and not coalesce(p.client_made, false) loop
    perform public.swap_for_injuries(w.id, coalesce(sore, '{}'), kit);
    perform public.trim_workout_sets(w.id, coalesce(keep, '{}'), 15);
  end loop;
  perform public.apply_food_rules(cid);
end $$;
revoke all on function public.trim_given_programme(uuid) from public, anon, authenticated;

-- Everyone already on self-guided or a trial.
do $$
declare c record;
begin
  for c in select id from profiles where status::text in ('self_guided', 'trial') loop
    perform public.apply_food_rules(c.id);
  end loop;
end $$;
