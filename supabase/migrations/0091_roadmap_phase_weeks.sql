-- Roadmap phase lengths (Adam, 15 Dec 2026 NZ).
-- Every phase still runs until the next one starts. This adds a set length for the LAST phase, so it can
-- have an end date too (blank = open-ended, as before). Lengths of the other phases are changed in the app
-- by moving the phases after them, so they need nothing new here.
-- Run after 0066. Main database only. Safe to run more than once.

alter table public.roadmap_phases add column if not exists length_weeks smallint;
alter table public.roadmap_phases drop constraint if exists roadmap_phases_length_weeks_check;
alter table public.roadmap_phases add constraint roadmap_phases_length_weeks_check check (length_weeks is null or length_weeks between 1 and 104);

notify pgrst, 'reload schema';
