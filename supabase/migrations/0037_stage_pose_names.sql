-- Stage photo poses (30 Nov 2026): competitors' check-in photo slots now use their class's
-- stage poses (quarter turns, then the class poses or mandatories) instead of generic names.
--   1. Pose lists that were only ever the old standard list go back to "standard", so they pick up
--      the new names. Lists Adam actually edited are left alone.
--   2. Competitors' existing photos are renamed to the new slot names, so before-and-after still lines up.
-- Safe to run more than once.

update public.client_settings set poses = null
where poses is not null and (
  poses = array['Relaxed front','Relaxed side','Relaxed back']
  or poses = array['Relaxed front','Relaxed side','Relaxed back','Front pose','Quarter turn left','Back pose','Quarter turn right']
  or poses = array['Relaxed front','Relaxed side','Relaxed back','Front pose','Back pose','Left side','Right side']
  or poses = array['Relaxed front','Relaxed side','Relaxed back','Front double biceps','Side chest','Back double biceps','Side triceps','Abdominals and thigh']
  or poses = array['Relaxed front','Relaxed side','Relaxed back','Front double biceps','Side chest','Back double biceps','Abdominals and thigh','Vacuum','Favourite classic pose']
  or poses = array['Relaxed front','Relaxed side','Relaxed back','Front double biceps','Front lat spread','Side chest','Back double biceps','Back lat spread','Side triceps','Abdominals and thigh','Most muscular']
);

update public.progress_photos p
set pose = case p.pose
  when 'Front pose' then 'Quarter turn: front'
  when 'Back pose' then 'Quarter turn: back'
  when 'Quarter turn left' then 'Quarter turn: left side'
  when 'Left side' then 'Quarter turn: left side'
  when 'Quarter turn right' then 'Quarter turn: right side'
  when 'Right side' then 'Quarter turn: right side'
  when 'Vacuum' then 'Front vacuum'
end
from public.client_intake i
where i.client_id = p.client_id and i.competes
  and p.pose in ('Front pose', 'Back pose', 'Quarter turn left', 'Left side', 'Quarter turn right', 'Right side', 'Vacuum')
  and not exists (select 1 from public.client_settings s where s.client_id = p.client_id and s.poses is not null);
