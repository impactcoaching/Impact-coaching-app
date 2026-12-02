-- 0057: stopgap YouTube demos for the most-used template exercises and the warm-up / cool-down moves (2 Dec 2026 NZ).
-- Safe to run more than once. Only fills a demo link where there isn't one already, so it never
-- replaces a link Adam has set. Adam's own uploaded video always plays instead of the link (getDemo checks
-- demo_path first), so filming a move later needs no change here.
-- Channels: neutral exercise libraries, gyms, equipment makers, hospitals and physio clinics only.
-- Every video was checked on 2 Dec 2026: it exists and YouTube allows it to be embedded.
-- To play only part of a clip, add &start=5&end=20 (seconds) to the link in Library.
-- No new tables, so row level security is unchanged.

update public.exercises e
set demo_url = v.url
from (values
  ('Hanging knee raise', 'https://www.youtube.com/watch?v=O7iDA3ory-w'),                             -- PureGym
  ('Cable crunch', 'https://www.youtube.com/watch?v=3qjoXDTuyOE'),                                   -- Bodybuilding.com
  ('Reverse crunch', 'https://www.youtube.com/watch?v=XY8KzdDcMFg'),                                 -- PureGym
  ('Hack squat', 'https://www.youtube.com/watch?v=scs5XcsZuc8'),                                     -- PureGym
  ('Wide-grip lat pulldown', 'https://www.youtube.com/watch?v=7JnP8dFbS14'),                         -- PureGym
  ('Decline crunch', 'https://www.youtube.com/watch?v=N7hf1_vcX5w'),                                 -- PureGym
  ('Pull-up', 'https://www.youtube.com/watch?v=PHdHnZcbsB8'),                                        -- PureGym
  ('Hanging leg raise', 'https://www.youtube.com/watch?v=Yrtvs-nEnk0'),                              -- PureGym
  ('Lateral raise', 'https://www.youtube.com/watch?v=z-kOn7flIZg'),                                  -- PureGym
  ('Barbell back squat', 'https://www.youtube.com/watch?v=rrJIyZGlK8c'),                             -- PureGym
  ('Romanian deadlift', 'https://www.youtube.com/watch?v=zU-f6DMCdAI'),                              -- PureGym
  ('Straight-arm cable pulldown', 'https://www.youtube.com/watch?v=ey9Fv3FGrRg'),                    -- PureGym
  ('Leg extension', 'https://www.youtube.com/watch?v=4ZDm5EbiFI8'),                                  -- PureGym
  ('Incline dumbbell press', 'https://www.youtube.com/watch?v=oZVCBM9f8Eo'),                         -- PureGym
  ('Seated dumbbell shoulder press', 'https://www.youtube.com/watch?v=TsduLWuhlFM'),                 -- PureGym
  ('Lying leg curl', 'https://www.youtube.com/watch?v=SbSNUXPRkc8'),                                 -- PureGym
  ('Crunch', 'https://www.youtube.com/watch?v=NnVhqMQRvmM'),                                         -- PureGym
  ('Close-grip bench press', 'https://www.youtube.com/watch?v=DzA2xZhDGeo'),                         -- PureGym
  ('Wide-grip seated cable row', 'https://www.youtube.com/watch?v=lJoozxC0Rns'),                     -- PureGym
  ('Barbell hip thrust', 'https://www.youtube.com/watch?v=aweBS7K71l8'),                             -- PureGym
  ('Standing calf raise', 'https://www.youtube.com/watch?v=Zep-wKHWkNM'),                            -- PureGym
  ('Seated leg curl', 'https://www.youtube.com/watch?v=G5iP_YcDQdE'),                                -- National Academy of Sports Medicine (NASM)
  ('Cable lateral raise', 'https://www.youtube.com/watch?v=Z5FA9aq3L6A'),                            -- PureGym
  ('Barbell row', 'https://www.youtube.com/watch?v=FsK19s8eGFs'),                                    -- PureGym
  ('Bulgarian split squat', 'https://www.youtube.com/watch?v=TEXl2b3__S4'),                          -- PureGym
  ('Reverse pec deck', 'https://www.youtube.com/watch?v=v0rJuhEa59c'),                               -- FIT.nl
  ('Barbell curl', 'https://www.youtube.com/watch?v=N5x5M1x1Gd0'),                                   -- PureGym
  ('Walking lunge', 'https://www.youtube.com/watch?v=mAgbXQdd4LM'),                                  -- PureGym
  ('Single-arm lat pulldown', 'https://www.youtube.com/watch?v=LPahgWM7eUU'),                        -- PureGym
  ('Standing barbell overhead press', 'https://www.youtube.com/watch?v=Y0Bxr57uPbk'),                -- PureGym
  ('Skull crusher', 'https://www.youtube.com/watch?v=sDxcKjCqXAo'),                                  -- PureGym
  ('Chest-supported T-bar row', 'https://www.youtube.com/watch?v=Bc0kfoIrMIE'),                      -- Exigo Strength
  ('Single-arm cable row', 'https://www.youtube.com/watch?v=1jN6qeXdvWA'),                           -- Robur Exercise Library
  ('Machine chest press', 'https://www.youtube.com/watch?v=CIykDiF4sfg'),                            -- PureGym
  ('Barbell bench press', 'https://www.youtube.com/watch?v=CjHIKDQ4RQo'),                            -- PureGym
  ('One-arm dumbbell row', 'https://www.youtube.com/watch?v=ZRSGpBUVcNw'),                           -- PureGym
  ('EZ-bar curl', 'https://www.youtube.com/watch?v=PpLPrakn0eQ'),                                    -- Horton Barbell
  ('Incline dumbbell curl', 'https://www.youtube.com/watch?v=XVQBeug_9LU'),                          -- PureGym
  ('Machine shoulder press', 'https://www.youtube.com/watch?v=GcY6TZxfS0k'),                         -- PureGym
  ('Upright row (cable)', 'https://www.youtube.com/watch?v=WNz7O59GORA'),                            -- PureGym
  ('Cable kickback', 'https://www.youtube.com/watch?v=SqO-VUEak2M'),                                 -- PureGym
  ('Bent-over rear delt raise', 'https://www.youtube.com/watch?v=nlkF7_2O_Lw'),                      -- PureGym
  ('Hip abduction machine', 'https://www.youtube.com/watch?v=G_8LItOiZ0Q'),                          -- PureGym
  ('Incline dumbbell fly', 'https://www.youtube.com/watch?v=JSDpq14vCZ8'),                           -- PureGym
  ('Close-grip lat pulldown', 'https://www.youtube.com/watch?v=IjoFCmLX7z0'),                        -- PureGym
  ('Dumbbell upright row', 'https://www.youtube.com/watch?v=Rd5AsxOGqss'),                           -- PureGym
  ('Face pull', 'https://www.youtube.com/watch?v=0Po47vvj9g4'),                                      -- PureGym
  ('Leg press', 'https://www.youtube.com/watch?v=q4W4_VJbKW0'),                                      -- PureGym
  ('Dumbbell bench press', 'https://www.youtube.com/watch?v=AduT4Eq-iP0'),                           -- PureGym
  ('Cable crossover', 'https://www.youtube.com/watch?v=QcTcWpkn_bw'),                                -- PureGym
  ('Chest dip', 'https://www.youtube.com/watch?v=2HYAeF6o7Bc'),                                      -- PureGym
  ('Pec deck', 'https://www.youtube.com/watch?v=eGjt4lk6g34'),                                       -- PureGym
  ('Rope pushdown', 'https://www.youtube.com/watch?v=LXkCrxn3caQ'),                                  -- PureGym
  ('Conventional deadlift', 'https://www.youtube.com/watch?v=GxsLrTzyGUU'),                          -- PureGym
  ('Incline barbell bench press', 'https://www.youtube.com/watch?v=2jFFCy8JBU8'),                    -- PureGym
  ('Bike, easy', 'https://www.youtube.com/watch?v=NwwDBARCGgo'),                                     -- PureGym
  ('Rower, easy', 'https://www.youtube.com/watch?v=6_eLpWiNijE'),                                    -- PureGym
  ('Cross-trainer, easy', 'https://www.youtube.com/watch?v=yISC2qwdh9I'),                            -- PureGym
  ('March or jog on the spot', 'https://www.youtube.com/watch?v=9wl_AiNhYP0'),                       -- Rehab My Patient
  ('Leg swings', 'https://www.youtube.com/watch?v=difYoBtZi2s'),                                     -- PureGym
  ('Bodyweight squat', 'https://www.youtube.com/watch?v=l83R5PblSMA'),                               -- PureGym
  ('Glute bridge', 'https://www.youtube.com/watch?v=tqp5XQPpTxY'),                                   -- PureGym
  ('Arm circles', 'https://www.youtube.com/watch?v=3STTSi_jdHk'),                                    -- Nuffield Health
  ('Scapular push-up', 'https://www.youtube.com/watch?v=fP8iNMgXdbI'),                               -- CORE Chiropractic
  ('Wall slide', 'https://www.youtube.com/watch?v=Eaj_NG5_hIo'),                                     -- BESS - British Elbow & Shoulder Society
  ('Cat-cow', 'https://www.youtube.com/watch?v=CE_5RWjFA3Q'),                                        -- PureGym
  ('Thread the needle', 'https://www.youtube.com/watch?v=gs0A703rTJg'),                              -- Next Step Physical Therapy & Sports Performance
  ('Dead hang', 'https://www.youtube.com/watch?v=Nc-JGSZZMAQ'),                                      -- Pike Fitness
  ('Prone Y raise', 'https://www.youtube.com/watch?v=juoKsTqy77E'),                                  -- PhysioExercise
  ('Standing hamstring stretch', 'https://www.youtube.com/watch?v=fsZebJN-gqk'),                     -- PureGym
  ('Figure-four glute stretch', 'https://www.youtube.com/watch?v=VgjgTGnBkx0'),                      -- PureGym
  ('Wall calf stretch', 'https://www.youtube.com/watch?v=y01ri_43G50'),                              -- Bupa Health
  ('Doorway chest stretch', 'https://www.youtube.com/watch?v=B9uY01NoqBg'),                          -- Baptist Health
  ('Child''s pose reach', 'https://www.youtube.com/watch?v=_ZX_zTOBgp8'),                            -- National Academy of Sports Medicine (NASM)
  ('Cross-body shoulder stretch', 'https://www.youtube.com/watch?v=Pg0JvLSfWwM'),                    -- OriGym
  ('Overhead triceps stretch', 'https://www.youtube.com/watch?v=cPTrm13hSSo'),                       -- PureGym
  ('90/90 hip switch', 'https://www.youtube.com/watch?v=f_7qIPxw6nE'),                               -- PureGym
  ('Half-kneeling hip flexor stretch', 'https://www.youtube.com/watch?v=iZ1eZBY4fwM'),               -- PureGym
  ('Knee-to-wall ankle rock', 'https://www.youtube.com/watch?v=WBD8DJ2du8I'),                        -- Resilience Physical Therapy and Wellness
  ('Deep squat hold', 'https://www.youtube.com/watch?v=D3zYzIlbjXM'),                                -- AV High Performance Academy
  ('Open book rotation', 'https://www.youtube.com/watch?v=orrR7_9H22I'),                             -- IPA Physio
  ('Band or broomstick pass-through', 'https://www.youtube.com/watch?v=UvWvn6LCF24'),                -- SJ Sports Therapy Ltd
  ('Lying hamstring stretch', 'https://www.youtube.com/watch?v=5P3E8Pec_L8'),                        -- PureGym
  ('Inchworm', 'https://www.youtube.com/watch?v=rmCOifHCDKE'),                                       -- Nuffield Health
  ('Child''s pose', 'https://www.youtube.com/watch?v=_ZX_zTOBgp8'),                                  -- National Academy of Sports Medicine (NASM)
  ('Pigeon stretch', 'https://www.youtube.com/watch?v=wePPX_zzYKY'),                                 -- PureGym
  ('Hip circles', 'https://www.youtube.com/watch?v=D_kQzMB_HkY'),                                    -- Sporting Health Club
  ('Lat stretch on a bench', 'https://www.youtube.com/watch?v=QxNWOeYgnTo')                         -- U.S. Forces Fitness
) as v(name, url)
where e.name = v.name
  and (e.demo_url is null or e.demo_url = '');
