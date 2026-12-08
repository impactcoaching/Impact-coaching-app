-- 0072: shopping list and food stock (Adam, 8 Dec 2026).
-- A client asked for a weekly shopping list from their plan; Adam added a stock list that goes down as they log food.
--   1. foods.pack_g / pack_name: a usual pack size, so the shopping list can say "2 × 500 g pot" instead of "870 g".
--      Filled in for the app's own common foods. Empty = the list rounds up to the nearest 50 g.
--   2. food_stock: what a client has remaining at home, per food, in grams (ml for drinks).
--      Client reads and writes own rows; coach (is_coach()) reads all. Nothing is shown on the coach side.
--   3. A trigger on food_logs: logging a food that has some remaining takes its grams off; editing or deleting
--      a diary entry puts it right. Eating-out entries never touch stock, stock never goes below zero, and
--      entries logged before a food was added to stock are left alone. Logging a cooked food ("Basmati rice,
--      cooked") takes the raw amount off its raw or dry version ("Basmati rice, dry") using cooked_ratio (0059).
-- Run on BOTH databases (Adam's app and the trial copy). Safe to run more than once. Run the whole file in one go.

-- 1. Pack sizes.
alter table public.foods add column if not exists pack_g numeric(7,1) check (pack_g > 0 and pack_g <= 20000);
alter table public.foods add column if not exists pack_name text check (char_length(pack_name) <= 40);

update public.foods f set pack_g = p.g, pack_name = p.name
from (values
  ('Chicken breast, raw, skinless', 600, '600 g pack'),
  ('Chicken thigh, raw, skinless', 500, '500 g pack'),
  ('Turkey mince, 5% fat, raw', 500, '500 g pack'),
  ('Beef mince, 5% fat, raw', 500, '500 g pack'),
  ('Beef mince, 10% fat, raw', 500, '500 g pack'),
  ('Beef steak, sirloin, raw', 225, 'steak'),
  ('Pork loin steak, raw', 400, '400 g pack'),
  ('Lamb mince, raw', 500, '500 g pack'),
  ('Salmon fillet, raw', 240, 'pack of 2 fillets'),
  ('Cod fillet, raw', 260, 'pack of 2 fillets'),
  ('White fish (hoki/basa), raw', 400, '400 g pack'),
  ('Prawns, cooked', 225, '225 g pack'),
  ('Tuna in spring water, drained', 112, 'tin'),
  ('Ham, sliced', 120, '120 g pack'),
  ('Bacon medallions, raw', 300, '300 g pack'),
  ('Egg, whole', 300, 'box of 6'),
  ('Egg whites, liquid', 500, '500 ml carton'),
  ('Tofu, firm', 280, '280 g block'),
  ('Tempeh', 200, '200 g pack'),
  ('Greek yoghurt, 0% fat', 500, '500 g pot'),
  ('Greek yoghurt, full fat', 500, '500 g pot'),
  ('Skyr, plain', 450, '450 g pot'),
  ('Cottage cheese, low fat', 300, '300 g tub'),
  ('Soya yoghurt, plain', 500, '500 g pot'),
  ('Cheddar cheese', 350, '350 g block'),
  ('Mozzarella, light', 125, 'ball'),
  ('Halloumi', 225, '225 g block'),
  ('Milk, semi-skimmed / light blue', 1000, '1 litre'),
  ('Milk, skimmed / trim', 1000, '1 litre'),
  ('Milk, whole / blue top', 1000, '1 litre'),
  ('Almond drink, unsweetened', 1000, '1 litre carton'),
  ('Oat drink', 1000, '1 litre carton'),
  ('Soya milk, unsweetened', 1000, '1 litre carton'),
  ('Whey protein powder', 1000, '1 kg tub'),
  ('Chickpeas, tinned, drained', 240, 'tin'),
  ('Baked beans', 415, 'tin'),
  ('Edamame beans, frozen', 500, '500 g bag'),
  ('Lentils, dry (red)', 500, '500 g bag'),
  ('White rice, dry', 1000, '1 kg bag'),
  ('Basmati rice, dry', 1000, '1 kg bag'),
  ('Brown rice, dry', 1000, '1 kg bag'),
  ('Microwave rice pouch, plain', 250, 'pouch'),
  ('Pasta, dry', 500, '500 g bag'),
  ('Oats, rolled', 1000, '1 kg bag'),
  ('Potato, raw', 2000, '2 kg bag'),
  ('Sweet potato, raw', 1000, '1 kg bag'),
  ('Kumara, raw', 1000, '1 kg bag'),
  ('Wholemeal bread', 800, '800 g loaf'),
  ('White bread', 800, '800 g loaf'),
  ('Sourdough bread', 400, '400 g loaf'),
  ('Bagel, plain', 425, 'pack of 5'),
  ('Wrap, white', 490, 'pack of 8'),
  ('Rice cakes', 130, '130 g pack'),
  ('Cream of rice, dry', 1000, '1 kg bag'),
  ('Granola', 500, '500 g bag'),
  ('Couscous, dry', 500, '500 g bag'),
  ('Quinoa, dry', 300, '300 g bag'),
  ('Banana', 120, 'banana'),
  ('Apple', 150, 'apple'),
  ('Orange', 140, 'orange'),
  ('Kiwifruit', 75, 'kiwi'),
  ('Blueberries', 150, '150 g punnet'),
  ('Strawberries', 400, '400 g punnet'),
  ('Raspberries', 150, '150 g punnet'),
  ('Frozen mixed berries', 500, '500 g bag'),
  ('Grapes', 500, '500 g bag'),
  ('Dates, dried', 250, '250 g pack'),
  ('Raisins', 500, '500 g bag'),
  ('Broccoli', 350, 'head'),
  ('Spinach', 200, '200 g bag'),
  ('Green beans', 200, '200 g pack'),
  ('Carrots', 1000, '1 kg bag'),
  ('Mixed salad leaves', 120, '120 g bag'),
  ('Cucumber', 300, 'cucumber'),
  ('Bell pepper', 160, 'pepper'),
  ('Onion', 150, 'onion'),
  ('Mushrooms', 250, '250 g punnet'),
  ('Courgette / zucchini', 200, 'courgette'),
  ('Frozen mixed veg', 1000, '1 kg bag'),
  ('Asparagus', 250, '250 g bunch'),
  ('Avocado', 140, 'avocado'),
  ('Olive oil', 500, '500 ml bottle'),
  ('Butter', 250, '250 g block'),
  ('Peanut butter', 340, '340 g jar'),
  ('Almonds', 200, '200 g bag'),
  ('Walnuts', 150, '150 g bag'),
  ('Chia seeds', 250, '250 g bag'),
  ('Dark chocolate, 70%', 100, '100 g bar'),
  ('Honey', 340, '340 g jar'),
  ('Jam', 340, '340 g jar'),
  ('Hummus', 200, '200 g tub'),
  ('Salsa', 300, '300 g jar')
) as p(n, g, name)
where f.owner_id is null and lower(f.name) = lower(p.n) and f.pack_g is null;

-- 2. What's remaining at home.
create table if not exists public.food_stock (
  client_id uuid not null references public.profiles (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete cascade,
  grams numeric(8,1) not null default 0 check (grams >= 0 and grams <= 100000),
  started_at timestamptz not null default now(),   -- diary entries from before this never change it
  updated_at timestamptz not null default now(),
  primary key (client_id, food_id)
);

alter table public.food_stock enable row level security;
drop policy if exists "food stock: read own or coach" on public.food_stock;
create policy "food stock: read own or coach" on public.food_stock for select using (client_id = auth.uid() or public.is_coach());
drop policy if exists "food stock: client inserts own" on public.food_stock;
create policy "food stock: client inserts own" on public.food_stock for insert with check (client_id = auth.uid());
drop policy if exists "food stock: client updates own" on public.food_stock;
create policy "food stock: client updates own" on public.food_stock for update using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "food stock: client deletes own" on public.food_stock;
create policy "food stock: client deletes own" on public.food_stock for delete using (client_id = auth.uid());

-- 3. Logging takes food off. sign = 1 takes off, -1 puts back.
create or replace function public.stock_adjust(who uuid, food uuid, g numeric, logged_at timestamptz, sign int)
returns void language plpgsql security definer set search_path = public as $$
declare
  hit int;
  f record;
  raw record;
begin
  if who is null or food is null or g is null or g <= 0 then return; end if;
  update public.food_stock s
    set grams = greatest(0, least(100000, s.grams - sign * g)), updated_at = now()
    where s.client_id = who and s.food_id = food and s.started_at <= logged_at;
  get diagnostics hit = row_count;
  if hit > 0 then return; end if;
  -- Not in stock: if it's a cooked food, use its raw or dry version that is (same name before the comma).
  select name into f from public.foods where id = food;
  if f.name is null or f.name !~* ',\s*(cooked|grilled|boiled|roasted)\M' then return; end if;
  select s.food_id, r.cooked_ratio into raw
    from public.food_stock s join public.foods r on r.id = s.food_id
    where s.client_id = who and s.started_at <= logged_at and r.cooked_ratio > 0
      and lower(split_part(r.name, ',', 1)) = lower(split_part(f.name, ',', 1))
    limit 1;
  if raw.food_id is null then return; end if;
  update public.food_stock s
    set grams = greatest(0, least(100000, s.grams - sign * round(g / raw.cooked_ratio, 1))), updated_at = now()
    where s.client_id = who and s.food_id = raw.food_id;
end;
$$;
revoke all on function public.stock_adjust(uuid, uuid, numeric, timestamptz, int) from public, anon, authenticated;

create or replace function public.food_logs_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and not old.eating_out then
    perform public.stock_adjust(old.client_id, old.food_id, old.grams, old.created_at, -1);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and not new.eating_out then
    perform public.stock_adjust(new.client_id, new.food_id, new.grams, new.created_at, 1);
  end if;
  return null;
end;
$$;
revoke all on function public.food_logs_stock() from public, anon, authenticated;

drop trigger if exists food_logs_stock on public.food_logs;
create trigger food_logs_stock after insert or update of grams, food_id, eating_out or delete on public.food_logs
  for each row execute function public.food_logs_stock();
