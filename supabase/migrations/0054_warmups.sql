-- 0054: warm-ups, cool-downs and extra mobility around each workout (Adam, 2 Dec 2026 NZ).
-- Safe to run more than once. No new tables, so row level security stays as it is:
--   client_settings: client reads own, coach writes (0006).
--   workouts: client reads own live, coach writes (0004).
--   workout_logs: client writes own, coach reads all (0004).

-- ---------- Adam's switches per client ----------
alter table public.client_settings add column if not exists warmups boolean not null default true;
alter table public.client_settings add column if not exists cooldowns boolean not null default true;
alter table public.client_settings add column if not exists ramp_sets boolean not null default true;
alter table public.client_settings add column if not exists mobility text[] not null default '{}';

-- ---------- per session: null = built automatically, {"off": true}, or {"moves": [{name, dose}]} ----------
alter table public.workouts add column if not exists warmup jsonb;
alter table public.workouts add column if not exists cooldown jsonb;

-- ---------- what the client did: {"warmup": "done"|"part"|"skipped", "cooldown": ..., "mobility": ...} ----------
alter table public.workout_logs add column if not exists warm_done jsonb;

-- ---------- mobility and stretch moves for the library ----------
-- Muscle "Mobility" keeps them out of the way of the lifts. Add a demo (your own video or a YouTube link) in Library.
insert into public.exercises (name, muscle, equipment) values
  ('Bike, easy', 'Cardio', '{bike}'),
  ('Rower, easy', 'Cardio', '{rower}'),
  ('Cross-trainer, easy', 'Cardio', '{crosstrainer}'),
  ('March or jog on the spot', 'Cardio', '{}'),
  ('Walk it off', 'Cardio', '{}'),
  ('Leg swings', 'Mobility', '{}'),
  ('World''s greatest stretch', 'Mobility', '{}'),
  ('Bodyweight squat', 'Quads', '{}'),
  ('Glute bridge', 'Glutes', '{}'),
  ('Arm circles', 'Mobility', '{}'),
  ('Scapular push-up', 'Mobility', '{}'),
  ('Band pull-apart', 'Shoulders', '{bands}'),
  ('Wall slide', 'Mobility', '{}'),
  ('Cat-cow', 'Mobility', '{}'),
  ('Thread the needle', 'Mobility', '{}'),
  ('Dead hang', 'Mobility', '{pullup}'),
  ('Prone Y raise', 'Mobility', '{}'),
  ('Couch stretch', 'Mobility', '{}'),
  ('Standing hamstring stretch', 'Mobility', '{}'),
  ('Figure-four glute stretch', 'Mobility', '{}'),
  ('Wall calf stretch', 'Mobility', '{}'),
  ('Doorway chest stretch', 'Mobility', '{}'),
  ('Child''s pose reach', 'Mobility', '{}'),
  ('Cross-body shoulder stretch', 'Mobility', '{}'),
  ('Overhead triceps stretch', 'Mobility', '{}'),
  ('90/90 hip switch', 'Mobility', '{}'),
  ('Half-kneeling hip flexor stretch', 'Mobility', '{}'),
  ('Knee-to-wall ankle rock', 'Mobility', '{}'),
  ('Deep squat hold', 'Mobility', '{}'),
  ('Open book rotation', 'Mobility', '{}'),
  ('Band or broomstick pass-through', 'Mobility', '{}'),
  ('Lying hamstring stretch', 'Mobility', '{}'),
  ('Inchworm', 'Full body', '{}'),
  ('Child''s pose', 'Mobility', '{}'),
  ('Lying spinal twist', 'Mobility', '{}'),
  ('Pigeon stretch', 'Mobility', '{}'),
  ('Hip circles', 'Mobility', '{}'),
  ('Lat stretch on a bench', 'Mobility', '{bench}')
on conflict (name) do nothing;
