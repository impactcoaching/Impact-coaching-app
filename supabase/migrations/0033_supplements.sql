-- Supplements Adam prescribes per client (29 Nov 2026).
--   client_settings.supplements: a list of {id, name, amount, often, timing, notes}, up to 20.
--   client_settings already lets the client read their own row and only Adam write it.
--   Daily ticks reuse habit_logs (client writes own, Adam reads all) with ids starting "sup:".
-- Safe to run more than once.

alter table public.client_settings add column if not exists supplements jsonb not null default '[]'::jsonb;
alter table public.client_settings drop constraint if exists client_settings_supplements_valid;
alter table public.client_settings add constraint client_settings_supplements_valid
  check (jsonb_typeof(supplements) = 'array' and jsonb_array_length(supplements) <= 20);
