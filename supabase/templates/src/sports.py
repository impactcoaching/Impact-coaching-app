"""Sports athlete programmes: rugby union by position, other sports, and any-sport blocks.
python3 sports.py  ->  ../0098_sports_programmes/*.sql, ../sports_programmes_review.md and
../../migrations/0098_sports_exercises.sql.

How it's built: a phase (off-season, pre-season, in-season) sets the days, sets, reps and rest; an athlete profile
fills each slot with the exercise that suits the position or sport. No session has more than 15 working sets
(jumps, throws, sprints and carries all count; trunk and neck work don't)."""
import json, os
from sports_exercises import EX

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
WORDS = {2: "Two", 3: "Three", 4: "Four"}
TODAY_CAP = 15
GOAL = "Sports performance"

NOTE = {
    "jump": "Every rep as high or as far as you can. Full reset between reps.",
    "throw": "3 to 5 kg ball. Throw every rep as hard as you can.",
    "power": "Speed matters more than weight. Stop the set if the bar slows. New to this lift? Use Trap bar jump instead.",
    "loaded": "Light and fast. If the jump gets slow, take weight off.",
    "contrast": "Rest about 60 s after the lift, then jump. Full effort, land softly.",
    "nordic": "Lower as slowly as you can and catch yourself with your hands.",
    "copen": "Each side. Bend the top knee to make it easier.",
    "neck": "Hold each way: front, back, left and right. Build up slowly. Stop if you get pain, pins and needles or dizziness.",
    "carry": "Heavy, tall and quick. About 20 to 30 m.",
    "side": "Each side.",
    "sprint": "Flat out, then walk back. Leave the weight blank.",
}


def e(name, sets, lo, hi=None, *, rest=90, wu=0, rir=None, tempo=None, block="Strength", ss=False, note=None, time=False, inten=None, on="last"):
    d = {"exercise": name, "block": block}
    if ss: d["linked_to_previous"] = True
    if wu: d["warmup_sets"] = wu
    d["work_sets"] = sets
    d["reps_type"] = "time" if time else "range" if hi and hi != lo else "fixed"
    d["reps_min"] = lo
    d["reps_max"] = lo if hi is None else hi
    if tempo: d["tempo"] = tempo
    if rir is not None: d["effort_type"], d["effort_value"] = "RIR", str(rir)
    d["rest_seconds"] = rest
    if inten: d["intensifier"], d["intensifier_on"] = inten, on
    if note: d["notes"] = note
    return d


# ---------- slots ----------
ONE_SIDE = {"Bulgarian split squat", "Reverse lunge", "Walking lunge", "Step-up", "Lateral lunge", "Single-leg Romanian deadlift", "Barbell split squat",
            "Lateral step-up", "Cossack squat", "One-arm dumbbell row", "Half-kneeling landmine press", "Single-arm dumbbell shoulder press", "Landmine push press",
            "Suitcase carry", "Landmine rotation", "Cable woodchop", "Med ball rotational throw", "Lateral bound", "Single-leg hop and stick", "Single-leg box jump",
            "Kickstand Romanian deadlift", "Single-leg calf raise", "Half-kneeling single-arm cable row", "Barbell reverse lunge", "Kettlebell windmill",
            "Single-arm cable row", "Barbell step-up", "Banded psoas march", "Single-arm dumbbell press", "Front-foot-elevated split squat (dumbbell)", "Skater squat"}
CARRY = {"Farmer's walk", "Suitcase carry", "Sandbag carry", "Overhead carry", "Sled push", "Prowler push", "Sled pull", "Sled drag (backwards)", "Bear crawl"}


def side(name, note=None):
    return " ".join(x for x in [NOTE["side"] if name in ONE_SIDE else None, note] if x) or None


# Jumps that aren't about height or distance get their own reps and note.
JUMPS = {"Pogo jump": (10, "Quick and springy. Off the floor as fast as you can."), "Alternate-leg bound": (6, "6 contacts, long and powerful. Walk back."),
         "Drop landing": (3, "Land quietly, knees in line with your toes, and freeze for 2 seconds."), "Hurdle hop": (4, "4 low hurdles or cones. Quick off the floor each time."),
         "Drop jump": (3, "Low box, 20 to 40 cm. Off the floor fast, then as high as you can."), "Explosive push-up": (4, "Full effort. Reset between reps.")}


def jump(n, s, r, rest=90):
    if n in JUMPS: return e(n, s, JUMPS[n][0], rest=rest, block="Power", note=JUMPS[n][1])
    return e(n, s, r, rest=rest, block="Power", note=side(n, NOTE["throw"] if n.startswith("Med ball") else NOTE["jump"]))
def power(n, s, r, rest=150):
    if n in ("Trap bar jump", "Dumbbell squat jump"): return e(n, s, r, rest=120, wu=1, block="Power", note=NOTE["loaded"])
    lift = n in ("Hang power clean", "Power clean", "Hang power snatch", "Hang high pull", "Clean pull")
    return e(n, s, r, rest=rest, wu=2, block="Power", note=side(n, NOTE["power"] if lift else "Drive with your legs. Speed matters more than weight."))
def main(n, s, lo, hi, rir, rest=180, inten=None, note=None):
    # Dumbbell, goblet, pulldown and bodyweight lifts are awkward to load for very low reps, so they get a few more.
    if n.startswith(("Dumbbell", "Goblet", "Neutral-grip")) or n in ("Pull-up", "Chin-up"): lo, hi = lo + 3, hi + 3
    return e(n, s, lo, hi, rest=rest, wu=2, rir=rir, tempo="2-0-1-0", note=side(n, note), inten=inten, on="all")
def assist(n, s, lo, hi, rir=2, rest=90, inten=None, ss=False): return e(n, s, lo, hi, rest=rest, rir=rir, tempo="3-0-1-0", note=side(n), inten=inten, ss=ss)
def contrast(n, s, r): return e(n, s, r, rest=180, block="Power", ss=True, note=side(n, NOTE["contrast"]))
def ham(n, s, lo, hi): return e(n, s, 4, 6, rest=120, block="Robustness", note=NOTE["nordic"]) if n == "Nordic curl" else e(n, s, lo, hi, rest=75, rir=2, tempo="3-0-1-0", block="Robustness", note=side(n))
def robust(n, s, lo, hi, rest=60): return e(n, s, lo, hi, rest=rest, rir=2, block="Robustness", note=side(n))
def carry(n, s): return e(n, s, 20, 30, rest=90, block="Power" if "ush" in n else "Robustness", time=False, note="Reps are metres. " + ("Low, flat back, drive hard." if "ush" in n or "Sled" in n else "Heavy, tall and quick.") + (" Each side." if n in ONE_SIDE else "")) if n in CARRY else e(n, s, 15, rest=90, block="Robustness", time=True, note="Hold hard with a flat back. Sled or scrum machine, or against a solid wall.")
def trunk(n, s, lo=8, hi=12):
    if n in CARRY: return {**carry(n, s), "block": "Trunk"}
    if n == "Copenhagen plank": return e(n, s, 20, rest=45, block="Trunk", time=True, note=NOTE["copen"])
    return e(n, s, lo, hi, rest=45, rir=2, block="Trunk", note=side(n))
def neck(s): return e("Neck hold (four-way)", s, 15, rest=30, block="Trunk", time=True, note=NOTE["neck"])
def sprint(t, rest=150):
    n, s, r, extra = t
    return e(n, s, r, rest=rest, block="Speed", note=" ".join(x for x in [NOTE["sprint"], extra] if x))


FIELD_WARM = {"moves": [{"name": "Easy jog", "dose": "3 min, easy"}, {"name": "Leg swings", "dose": "10 each way, each leg"}, {"name": "World's greatest stretch", "dose": "5 each side, slow"},
                        {"name": "A-skip", "dose": "2 x 15 m"}, {"name": "Side shuffle", "dose": "2 x 10 m each way"}, {"name": "Build-up run", "dose": "4 x 40 m, building from 60% to 90%"}]}
GYM_WARM = {"moves": [{"name": "Easy cardio, your choice", "dose": "3 min, warm and a little out of breath"}, {"name": "Leg swings", "dose": "10 each way, each leg"},
                      {"name": "World's greatest stretch", "dose": "5 each side, slow"}, {"name": "Bodyweight squat", "dose": "10, slow, sit deep"}, {"name": "Pogo jump", "dose": "2 x 10, quick and light"}]}
UPPER_WARM = {"moves": [{"name": "Rower, easy", "dose": "3 min, warm and a little out of breath"}, {"name": "Arm circles", "dose": "10 forwards, 10 back"}, {"name": "Thread the needle", "dose": "6 each side"},
                        {"name": "Band pull-apart", "dose": "15, squeeze shoulder blades"}, {"name": "Scapular push-up", "dose": "10, arms straight"}]}

DROP = {"type": "drop", "drops": 1, "pct": 25}
RP = {"type": "rp", "mini": 2, "rest": 20}
CL = {"type": "cluster", "clusters": 2, "reps": 2, "rest": 20}


def S(day, name, warm, exs):
    return {"name": name, "weekdays": [day], "warmup": warm, "exercises": [x for x in exs if x]}


# ---------- the week for each phase ----------
def off4(p):
    nk = lambda s: neck(s) if p["neck"] else None
    return [
        S(1, "Lower strength", GYM_WARM, [jump(p["jumpV"], 3, 4), main(p["squat"], 4, 5, 7, 2), assist(p["hinge2"], 3, 8, 10, 2, 120), ham(p["ham"], 2, 8, 12), robust(p["calf"], 2, 10, 15), trunk(p["trunk"], 3), nk(1)]),
        S(2, "Upper strength", UPPER_WARM, [jump(p["throw"], 3, 5, 60), main(p["press"], 4, 5, 7, 2, 150), main(p["pull"], 4, 5, 8, 2, 150), assist(p["press2"], 2, 8, 12, 1, 75, None if p["press2"] in ("Dips", "Push-up") else DROP), assist(p["row2"], 2, 10, 12, 1, 75, DROP, ss=False), trunk(p["trunk2"], 3), nk(p["neck"])]),
        S(4, "Lower power", GYM_WARM, [opener(p), power(p["power"], 4, 4), main(p["hinge"], 4, 4, 6, 2), assist(p["single"], 3, 8, 10, 2, 90), ham("Nordic curl", 2, 4, 6), trunk("Copenhagen plank", 2)]),
        S(5, "Upper size and power", UPPER_WARM, [power(p["over"], 4, 5, 120), assist(p["press3"], 3, 8, 12, 2, 90), assist(p["row"], 3, 8, 12, 2, 90), robust(p["health"], 2, 12, 15), assist(p["arms"], 2, 10, 12, 1, 60, RP), trunk(p["trunk"], 3), nk(p["neck"])]),
    ]


def opener(p):
    n = p["opener"]
    if n.startswith(("Sprint", "Falling", "Down-up", "Side", "5-10", "Hill", "Curved")): return sprint((n, 2, 2, None), 120)
    return carry(n, 2)


def off3(p):
    nk = lambda s: neck(s) if p["neck"] else None
    return [
        S(1, "Strength, squat and press", GYM_WARM, [jump(p["jumpV"], 3, 4), main(p["squat"], 4, 5, 7, 2), main(p["press"], 3, 5, 8, 2, 150), assist(p["row2"], 3, 8, 12, 2, 75), ham(p["ham"], 2, 8, 12), trunk(p["trunk"], 3), nk(1)]),
        S(3, "Power, hinge and pull", GYM_WARM, [power(p["power"], 4, 4), main(p["hinge"], 3, 4, 6, 2), main(p["pull"], 3, 5, 8, 2, 150), assist(p["press3"], 3, 8, 12, 2, 90), carry(p["carry"], 2), trunk(p["trunk2"], 3), nk(p["neck"])]),
        S(5, "Single leg and size", GYM_WARM, [opener(p), power(p["over"], 3, 5, 120), assist(p["single"], 3, 8, 10, 2, 90), assist(p["row"], 3, 8, 12, 2, 90, DROP), ham("Nordic curl", 2, 4, 6), robust(p["health"], 2, 12, 15), trunk("Copenhagen plank", 2), nk(1)]),
    ]


def pre4(p):
    nk = lambda s: neck(s) if p["neck"] else None
    return [
        S(1, "Lower strength and power", GYM_WARM, [main(p["squat"], 4, 3, 5, 2, 0), contrast(p["contrast"], 4, 3), assist(p["hinge2"], 3, 6, 8, 2, 120), ham(p["ham"], 2, 6, 10), robust(p["calf"], 2, 8, 12), trunk(p["trunk"], 3), nk(1)]),
        S(2, "Speed, on the pitch" if p["field"] == "pitch" else f"Speed, {p['field']}", FIELD_WARM, [sprint(t) for t in p["speed"]]),
        S(4, "Upper strength and power", UPPER_WARM, [jump(p["throw"], 3, 4, 60), main(p["press"], 4, 3, 5, 2, 180), main(p["pull"], 4, 4, 6, 2, 150), power(p["over"], 3, 3, 120), trunk(p["trunk2"], 3, 6, 10), nk(p["neck"])]),
        S(5, "Full body power", GYM_WARM, [power(p["power"], 4, 3), main(p["hinge"], 3, 4, None, 2, 180, CL, "Heavy but quick: 2 reps, rest 20 s, 2 reps."), assist(p["single"], 3, 5, 8, 2, 90), assist(p["row"], 3, 6, 10, 2, 90), carry(p["carry"], 2), trunk("Copenhagen plank", 2)]),
    ]


def pre3(p):
    nk = lambda s: neck(s) if p["neck"] else None
    two = p["speed"][:2]
    return [
        S(1, "Lower strength and power", GYM_WARM, [main(p["squat"], 4, 3, 5, 2, 0), contrast(p["contrast"], 4, 3), assist(p["row"], 3, 6, 10, 2, 90), ham("Nordic curl", 2, 4, 6), robust(p["calf"], 2, 8, 12), trunk(p["trunk"], 3), nk(1)]),
        S(3, "Upper strength and power", UPPER_WARM, [jump(p["throw"], 3, 4, 60), main(p["press"], 4, 3, 5, 2, 180), main(p["pull"], 4, 4, 6, 2, 150), power(p["over"], 3, 3, 120), trunk(p["trunk2"], 3, 6, 10), nk(p["neck"])]),
        S(5, "Speed, then full body power", FIELD_WARM, [sprint((n, 2, r, x)) for n, s, r, x in two] + [power(p["power"], 4, 3), main(p["hinge"], 3, 4, None, 2, 180, CL, "Heavy but quick: 2 reps, rest 20 s, 2 reps."), assist(p["single"], 3, 5, 8, 2, 90), trunk("Copenhagen plank", 2)]),
    ]


def in2(p):
    nk = lambda s: neck(s) if p["neck"] else None
    return [
        S(1, "Strength, keep it", GYM_WARM, [main(p["squat"], 3, 3, 5, 2), main(p["press"], 3, 3, 5, 2, 150), assist(p["pull"], 3, 5, 8, 2, 120), ham("Nordic curl", 2, 4, 6), trunk(p["trunk"], 2), nk(p["neck"])]),
        S(3, "Power, stay sharp", GYM_WARM, [jump(p["jumpH"], 3, 3), power(p["power"], 3, 3), main(p["hinge"], 2, 3, 4, 3, 150, None, "Moderate weight, moved fast. You should walk out fresher than you came in."), assist(p["row"], 2, 6, 10, 2, 90), robust(p["health"], 2, 12, 15), trunk("Copenhagen plank", 2), nk(1)]),
    ]


def in3(p):
    ev = p["event"]
    return in2(p) + [S(5, f"Primer, day before the {ev}", FIELD_WARM, [
        sprint((p["primer"], 2, 2, "Sharp, not tiring.")), jump(p["jumpV"], 2, 3), jump(p["throw"], 2, 3, 60),
        e("Trap bar jump", 2, 3, rest=120, wu=1, block="Power", note="Light and fast. This should leave you feeling springy, not tired. In and out in 25 minutes.")])]


# ---------- profiles ----------
BASE = dict(neck=0, field="pitch", event="match", jumpV="Countermovement jump", jumpH="Broad jump", throw="Med ball chest pass", power="Hang power clean", contrast="Box jump",
            squat="Barbell back squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Bulgarian split squat", ham="Seated leg curl", press="Barbell bench press",
            press2="Incline dumbbell press", press3="Incline dumbbell press", over="Push press", pull="Weighted pull-up", row="One-arm dumbbell row", row2="Chest-supported dumbbell row",
            health="Face pull", carry="Farmer's walk", opener="Sprint, 10 m", trunk="Hanging leg raise", trunk2="Cable woodchop", calf="Standing calf raise machine", arms="Hammer curl", primer="Sprint, 10 m",
            speed=[("Sprint, 10 m", 3, 2, None), ("Sprint, 20 m", 3, 1, None), ("5-10-5 shuttle", 3, 1, None), ("Broad jump", 3, 3, "Stick each landing.")])


def P(**k): return {**BASE, **k}


RUGBY = {
    "prop": P(neck=2, why="Props win collisions and hold the scrum, so max strength, a strong neck and trunk, and power over the first 5 to 10 m come first.",
              jumpV="Box jump", jumpH="Broad jump", throw="Med ball chest pass", power="Hang high pull", contrast="Seated box jump", squat="Barbell back squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift",
              single="Barbell step-up", press="Barbell bench press", press2="Dips", press3="Close-grip bench press", over="Push press", pull="Barbell row", row="Chest-supported T-bar row", row2="Seated cable row", health="Face pull",
              carry="Farmer's walk", opener="Prowler push", trunk="Ab wheel rollout (kneeling)", trunk2="Landmine rotation", calf="Seated calf raise machine", arms="Hammer curl", primer="Down-up sprint, 10 m",
              speed=[("Sprint, 10 m", 3, 2, "Think first three steps."), ("Down-up sprint, 10 m", 3, 2, "Like getting off the floor to the next ruck."), ("Resisted sprint (sled)", 4, 1, "10 to 15 m, heavy enough to feel but still a run."), ("Scrum position hold", 3, 15, None)]),
    "hooker": P(neck=2, why="Hookers need a prop's neck and trunk, a back row's engine and an accurate throw, so this mixes heavy strength with overhead work and more running.",
                jumpV="Box jump", jumpH="Broad jump", throw="Med ball overhead throw", power="Hang power clean", contrast="Box jump", squat="Front squat", hinge="Trap bar deadlift", single="Barbell reverse lunge", press="Barbell bench press",
                press2="Half-kneeling landmine press", press3="Dumbbell bench press", over="Push press", pull="Weighted chin-up", row="Barbell row", row2="Seated cable row", health="Banded external rotation", carry="Farmer's walk", opener="Prowler push",
                trunk="Ab wheel rollout (kneeling)", trunk2="Landmine rotation", calf="Seated calf raise machine", arms="Skull crusher", primer="Down-up sprint, 10 m",
                speed=[("Sprint, 10 m", 3, 2, None), ("Down-up sprint, 10 m", 3, 2, None), ("Sprint, 20 m", 3, 1, None), ("Resisted sprint (sled)", 3, 1, "10 to 15 m.")]),
    "second row": P(neck=2, why="Second rows jump, lift and push. This leans on vertical power, strong hips and overhead strength, with squat and hinge choices that suit longer legs.",
                    jumpV="Countermovement jump", jumpH="Broad jump", throw="Med ball scoop toss (backwards)", power="Hang power clean", contrast="Countermovement jump", squat="Box squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Bulgarian split squat",
                    press="Dumbbell bench press", press2="Dips", press3="Neutral-grip dumbbell press", over="Push press", pull="Weighted pull-up", row="Chest-supported T-bar row", row2="Seated cable row", health="Face pull", carry="Farmer's walk", opener="Prowler push",
                    trunk="Hanging leg raise", trunk2="Suitcase carry", calf="Standing calf raise machine", arms="Hammer curl", primer="Sprint, 10 m",
                    speed=[("Sprint, 10 m", 3, 2, None), ("Down-up sprint, 10 m", 3, 1, None), ("Sprint, 20 m", 3, 1, None), ("Resisted sprint (sled)", 3, 1, "10 to 15 m.")]),
    "flanker": P(neck=2, why="Flankers make the most tackles and hit ruck after ruck. This builds repeat power, pulling strength over the ball and the legs to keep getting up and going again.",
                 jumpV="Box jump", jumpH="Broad jump", throw="Med ball rotational throw", power="Hang power clean", contrast="Hurdle hop", squat="Barbell back squat", hinge="Conventional deadlift", hinge2="Romanian deadlift", single="Walking lunge", press="Barbell bench press",
                 press2="Dumbbell bench press", press3="Dips", over="Landmine push press", pull="Weighted chin-up", row="Barbell row", row2="One-arm dumbbell row", health="Banded external rotation", carry="Sandbag carry", opener="Down-up sprint, 10 m",
                 trunk="Hanging leg raise", trunk2="Landmine rotation", calf="Standing calf raise machine", arms="Hammer curl", primer="Down-up sprint, 10 m",
                 speed=[("Down-up sprint, 10 m", 3, 2, None), ("Sprint, 20 m", 4, 1, None), ("5-10-5 shuttle", 3, 1, None), ("Sprint and stop", 3, 1, "Set yourself like you're about to tackle.")]),
    "number 8": P(neck=2, why="Number 8s carry hard from a standing start and off the base. This builds leg drive, horizontal power and heavy carrying strength.",
                  jumpV="Seated box jump", jumpH="Broad jump", throw="Med ball scoop toss (backwards)", power="Power clean", contrast="Broad jump", squat="Barbell back squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Barbell step-up", press="Barbell bench press",
                  press2="Incline dumbbell press", press3="Dips", over="Push press", pull="Weighted pull-up", row="Barbell row", row2="Chest-supported dumbbell row", health="Face pull", carry="Sandbag carry", opener="Prowler push",
                  trunk="Ab wheel rollout (kneeling)", trunk2="Landmine rotation", calf="Standing calf raise machine", arms="Hammer curl", primer="Sprint, 10 m",
                  speed=[("Falling start sprint, 10 m", 3, 2, None), ("Resisted sprint (sled)", 4, 1, "10 to 15 m."), ("Sprint, 20 m", 3, 1, None), ("Zigzag cone run", 3, 1, None)]),
    "scrum-half": P(neck=1, why="Scrum-halves cover ground all match in short, sharp bursts and pass from awkward positions. Quick feet, rotation and first-step speed lead.",
                    jumpV="Countermovement jump", jumpH="Lateral bound", throw="Med ball rotational throw", power="Hang power clean", contrast="Skater jump", squat="Front squat", hinge="Trap bar deadlift", hinge2="Single-leg Romanian deadlift", single="Lateral lunge", press="Dumbbell bench press",
                    press2="Half-kneeling landmine press", press3="Incline dumbbell press", over="Landmine push press", pull="Weighted chin-up", row="Single-arm cable row", row2="Chest-supported dumbbell row", health="Face pull", carry="Suitcase carry", opener="Side shuffle to sprint",
                    trunk="Hanging knee raise", trunk2="Cable woodchop", calf="Single-leg calf raise", arms="Dumbbell curl", primer="Sprint, 10 m",
                    speed=[("Sprint, 10 m", 3, 2, None), ("5-10-5 shuttle", 4, 1, None), ("Side shuffle to sprint", 3, 2, "One each way."), ("Curved sprint, 20 m", 3, 1, "Like a support line.")]),
    "fly-half": P(neck=1, why="Fly-halves kick, step and defend the channel. This looks after hips and groin for all that kicking and builds rotation, acceleration and tackle strength.",
                  jumpV="Countermovement jump", jumpH="Lateral bound", throw="Med ball rotational throw", power="Hang power clean", contrast="Box jump", squat="Front squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Bulgarian split squat", press="Barbell bench press",
                  press2="Half-kneeling landmine press", press3="Incline dumbbell press", over="Push press", pull="Weighted pull-up", row="One-arm dumbbell row", row2="Seated cable row", health="Face pull", carry="Suitcase carry", opener="Sprint, 10 m",
                  trunk="Banded psoas march", trunk2="Cable woodchop", calf="Single-leg calf raise", arms="Dumbbell curl", primer="Sprint, 10 m",
                  speed=[("Sprint, 10 m", 3, 2, None), ("Zigzag cone run", 3, 1, None), ("Sprint, 20 m", 3, 1, None), ("Sprint and stop", 3, 1, None)]),
    "centre": P(neck=1, why="Centres run hard lines and take big hits at speed. This is an even split of heavy strength, contact power and 10 to 30 m speed.",
                jumpV="Box jump", jumpH="Broad jump", throw="Med ball chest pass", power="Power clean", contrast="Hurdle hop", squat="Barbell back squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Bulgarian split squat", press="Barbell bench press",
                press2="Incline dumbbell press", press3="Dips", over="Push press", pull="Weighted pull-up", row="Barbell row", row2="Chest-supported dumbbell row", health="Face pull", carry="Farmer's walk", opener="Sprint, 20 m",
                trunk="Hanging leg raise", trunk2="Landmine rotation", calf="Standing calf raise machine", arms="Hammer curl", primer="Sprint, 20 m",
                speed=[("Sprint, 10 m", 3, 2, None), ("Sprint, 30 m", 3, 1, None), ("Zigzag cone run", 3, 1, None), ("Resisted sprint (sled)", 3, 1, "10 to 15 m.")]),
    "winger": P(neck=1, why="Wingers live on top speed. Flying sprints, bounds and hamstring strength lead, with enough upper body strength to finish through contact.",
                jumpV="Drop jump", jumpH="Alternate-leg bound", throw="Med ball scoop toss (backwards)", power="Hang power clean", contrast="Hurdle hop", squat="Barbell back squat", hinge="Trap bar deadlift", hinge2="Single-leg Romanian deadlift", single="Barbell step-up", ham="Lying leg curl", press="Barbell bench press",
                press2="Incline dumbbell press", press3="Dumbbell bench press", over="Push press", pull="Weighted pull-up", row="One-arm dumbbell row", row2="Seated cable row", health="Face pull", carry="Farmer's walk", opener="Sprint, 20 m",
                trunk="Hanging leg raise", trunk2="Cable woodchop", calf="Single-leg calf raise", arms="Dumbbell curl", primer="Sprint, 20 m",
                speed=[("Flying sprint, 20 m", 4, 1, "Rest 3 minutes. Top speed needs fresh legs."), ("Sprint, 20 m", 3, 1, None), ("Curved sprint, 20 m", 2, 2, "One each way."), ("Alternate-leg bound", 3, 6, "6 contacts.")]),
    "full-back": P(neck=1, why="Full-backs cover the most open field and go up for the high ball. Top speed, one-leg take-offs and safe landings lead.",
                   jumpV="Single-leg box jump", jumpH="Alternate-leg bound", throw="Med ball rotational throw", power="Hang power clean", contrast="Countermovement jump", squat="Front squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Barbell reverse lunge", ham="Lying leg curl", press="Dumbbell bench press",
                   press2="Half-kneeling landmine press", press3="Incline dumbbell press", over="Push press", pull="Weighted chin-up", row="One-arm dumbbell row", row2="Chest-supported dumbbell row", health="Face pull", carry="Suitcase carry", opener="Sprint, 20 m",
                   trunk="Banded psoas march", trunk2="Cable woodchop", calf="Single-leg calf raise", arms="Dumbbell curl", primer="Sprint, 20 m",
                   speed=[("Flying sprint, 20 m", 3, 1, "Rest 3 minutes. Top speed needs fresh legs."), ("Sprint, 20 m", 3, 1, None), ("Zigzag cone run", 3, 1, None), ("Single-leg hop and stick", 3, 3, "Each leg.")]),
}

SPORTS = {
    "Football": P(why="Lots of sprints, turns and kicks, so speed, hamstrings and groin get the most care.", jumpH="Lateral bound", throw="Med ball rotational throw", power="Trap bar jump", squat="Front squat", hinge="Trap bar deadlift", hinge2="Single-leg Romanian deadlift", over="Landmine push press", press="Dumbbell bench press", pull="Pull-up",
                  carry="Suitcase carry", trunk="Banded psoas march", calf="Single-leg calf raise", arms="Dumbbell curl", contrast="Hurdle hop",
                  speed=[("Sprint, 10 m", 3, 2, None), ("Flying sprint, 20 m", 3, 1, "Rest 3 minutes."), ("Zigzag cone run", 3, 1, None), ("Curved sprint, 20 m", 2, 2, "One each way.")]),
    "Netball": P(why="Jump, land, stop, go. Landing control and quick stops come first to look after knees and ankles, then height and first-step speed.", field="on court", jumpV="Drop landing", jumpH="Single-leg hop and stick", throw="Med ball chest pass", power="Dumbbell squat jump", squat="Goblet squat", hinge="Trap bar deadlift", hinge2="Single-leg Romanian deadlift",
                 single="Lateral lunge", press="Dumbbell bench press", over="Landmine push press", pull="Neutral-grip lat pulldown", carry="Suitcase carry", trunk="Hanging knee raise", calf="Single-leg calf raise", arms="Dumbbell curl", contrast="Countermovement jump",
                 speed=[("Sprint and stop", 3, 2, "Land like you've caught the ball."), ("Sprint, 10 m", 3, 2, None), ("Side shuffle to sprint", 3, 2, "One each way."), ("Lateral bound", 3, 3, "Each side.")]),
    "Hockey": P(why="Hockey is played low and fast, so this builds hips, hamstrings and a lower back that copes with the bent position, plus rotation for hitting.", jumpH="Lateral bound", throw="Med ball rotational throw", power="Hang power clean", squat="Front squat", hinge="Trap bar deadlift", hinge2="Romanian deadlift", single="Lateral lunge", press="Dumbbell bench press",
                over="Landmine push press", pull="Weighted chin-up", carry="Suitcase carry", trunk="Ab wheel rollout (kneeling)", contrast="Skater jump", arms="Hammer curl",
                speed=[("Sprint, 10 m", 3, 2, None), ("Sprint, 20 m", 3, 1, None), ("5-10-5 shuttle", 3, 1, None), ("Curved sprint, 20 m", 2, 2, "One each way.")]),
    "Basketball": P(why="Basketball is jumps, landings and short bursts. Vertical power leads, with calves, ankles and knees looked after.", field="on court", event="game", jumpV="Countermovement jump", jumpH="Lateral bound", power="Hang power clean", squat="Box squat", hinge="Trap bar deadlift", single="Bulgarian split squat", press="Dumbbell bench press",
                    pull="Weighted chin-up", carry="Suitcase carry", contrast="Drop jump", calf="Seated calf raise machine",
                    speed=[("Sprint, 10 m", 3, 2, None), ("Side shuffle to sprint", 3, 2, "One each way."), ("Sprint and stop", 3, 1, None), ("Hurdle hop", 3, 4, None)]),
    "Racket sports": P(why="For tennis, squash, badminton and padel. First-step speed, side-to-side strength and rotation lead, with extra shoulder care.", field="on court", jumpV="Pogo jump", jumpH="Lateral bound", throw="Med ball rotational throw", power="Trap bar jump", squat="Goblet squat", hinge="Trap bar deadlift", hinge2="Single-leg Romanian deadlift", single="Lateral lunge",
                       press="Dumbbell bench press", press2="Push-up", over="Landmine push press", pull="Chin-up", row="Single-arm cable row", health="Banded external rotation", carry="Suitcase carry", trunk="Hanging knee raise", calf="Single-leg calf raise", contrast="Skater jump", arms="Reverse curl", opener="Side shuffle to sprint",
                       speed=[("Side shuffle to sprint", 3, 2, "One each way."), ("Falling start sprint, 10 m", 3, 2, None), ("5-10-5 shuttle", 3, 1, None), ("Lateral bound", 3, 3, "Each side.")]),
    "Combat sports": P(neck=2, why="For boxing, MMA, judo, BJJ and wrestling. Rotation, grip, neck and pulling strength lead, without piling on size you'd have to make weight with.", field="outside or on the mats", event="fight", jumpV="Countermovement jump", jumpH="Broad jump", throw="Med ball rotational throw", power="Hang power clean", squat="Front squat", hinge="Trap bar deadlift", single="Barbell reverse lunge",
                       press="Barbell bench press", press3="Single-arm dumbbell press", over="Landmine push press", pull="Weighted chin-up", row="Barbell row", carry="Farmer's walk", trunk="Ab wheel rollout (kneeling)", trunk2="Landmine rotation", arms="Reverse curl", contrast="Hurdle hop", opener="Hill sprint",
                       speed=[("Sprint, 10 m", 3, 2, None), ("Down-up sprint, 10 m", 3, 2, None), ("Lateral bound", 3, 3, "Each side."), ("Explosive push-up", 3, 4, "Full reset between reps.")]),
    "Cricket": P(why="Bowlers, batters and fielders all need hips, trunk and shoulders that cope with long days. Rotation, single-leg strength and 20 m speed lead.", jumpV="Countermovement jump", jumpH="Single-leg hop and stick", throw="Med ball rotational throw", power="Trap bar jump", squat="Front squat", hinge="Trap bar deadlift", single="Front-foot-elevated split squat (dumbbell)", press="Dumbbell bench press",
                 over="Landmine push press", pull="Weighted chin-up", row="Single-arm cable row", health="Banded external rotation", carry="Suitcase carry", trunk="Ab wheel rollout (kneeling)", opener="Sprint, 20 m", primer="Sprint, 20 m",
                 speed=[("Sprint, 20 m", 4, 1, "Like a quick single."), ("Sprint and stop", 3, 1, "Turn for the second run."), ("Sprint, 30 m", 3, 1, None), ("Side shuffle to sprint", 3, 2, "One each way.")]),
    "Distance running": P(why="Two or three short, heavy sessions make you a stronger, springier runner without adding much size. Calves, hips and hamstrings get the most care.", field="on the track or grass", event="race", jumpV="Pogo jump", jumpH="Alternate-leg bound", throw="Med ball overhead throw", power="Trap bar jump", squat="Front squat", hinge="Trap bar deadlift", hinge2="Single-leg Romanian deadlift", single="Barbell step-up",
                          press="Dumbbell bench press", over="Landmine push press", pull="Chin-up", row="One-arm dumbbell row", carry="Suitcase carry", trunk="Hanging knee raise", calf="Seated calf raise machine", contrast="Hurdle hop", opener="Hill sprint", primer="Sprint, 20 m",
                          speed=[("Hill sprint", 4, 1, "About 8 seconds. Walk down."), ("Flying sprint, 20 m", 3, 1, "Rest 3 minutes. Fast but relaxed."), ("Alternate-leg bound", 3, 6, "6 contacts.")]),
}
NO_CARDIO = {"Distance running"}


# ---------- conditioning (the Cardio tab) ----------
def iv(day, kind, work, rest, rounds, target, notes=None):
    return {"day": day, "kind": kind, "minutes": round(rounds * (work + rest) / 60) + 5, "mode": "intervals", "target": target, "iv_work": work, "iv_rest": rest, "iv_rounds": rounds, "notes": notes}
def easy(day, kind, mins, notes=None): return {"day": day, "kind": kind, "minutes": mins, "mode": "rpe", "target": "4", "notes": notes}


def cardio(kind, phase, days):
    if kind is None or phase == "in-season": return None
    free = {4: (3, 6), 3: (2, 6)}[days]
    if phase == "off-season":
        s = {"tight": [easy(free[0], "Bike", 30, "Off your feet to give your joints a break."), iv(free[1], "Rower", 20, 40, 10, "Hard")],
             "loose": [easy(free[0], "Bike", 30), iv(free[1], "Run", 30, 30, 12, "Hard but repeatable")],
             "back": [easy(free[0], "Run", 25), iv(free[1], "Run", 15, 15, 20, "Fast but smooth")]}[kind]
    else:
        s = {"tight": [iv(free[0], "HIIT bike", 10, 20, 16, "All out", "Short and hard, like scrum, ruck, reset."), iv(free[1], "Rower", 30, 60, 8, "Hard")],
             "loose": [iv(free[0], "HIIT bike", 15, 30, 14, "All out"), iv(free[1], "Run", 30, 30, 16, "Hard but repeatable")],
             "back": [iv(free[0], "Run", 15, 15, 24, "Fast but smooth"), iv(free[1], "Run", 60, 60, 8, "Hard but repeatable")]}[kind]
    return {"weekly_minutes": sum(x["minutes"] for x in s), "daily_steps": None, "extra_counts": True, "sessions": [{k: v for k, v in x.items() if v is not None} for x in s]}


ENGINE = {"prop": "tight", "hooker": "loose", "second row": "tight", "flanker": "loose", "number 8": "loose"}

WEEKS = {
    "off-season": ["Find your weights. Leave 2 or 3 reps in the tank and write everything down.", "Same weights. Try for an extra rep on the big lifts.", "Hit the top of the range? Add 2.5 to 5 kg.", "Easier week: one set fewer on each lift, then start again a little heavier."],
    "pre-season": ["Learn the pairs. Move every rep fast.", "Add a little weight to the big lifts if every rep was quick.", "Your heaviest and fastest week. Full rest between sets.", "Easier week: one set fewer on each lift, same speed. Then go again."],
    "in-season": ["Settle in. Finish each session feeling fresher than you'd expect.", "Same weights, faster reps.", "Add a little weight only if you've recovered well.", "Tough match or sore? Drop a set from everything. That's not losing progress."],
}


def phase_note(phase, days, p, has_cardio):
    ev = p["event"]
    if phase == "off-season":
        a = f"{WORDS[days]} gym sessions a week to build size, strength and a base of power. The fast work comes first in each session while you're fresh, then the heavy lifts, then the work that keeps you robust. Leave 2 reps in the tank on the big lifts and add weight when you reach the top of the range."
    elif phase == "pre-season":
        fri = " Friday starts with a few sprints, so do those on grass or anywhere with 20 to 30 m of clear space, then lift." if days == 3 else ""
        a = f"{WORDS[days]} sessions a week to turn strength into speed and power. Lifts are heavier with fewer reps, and some are paired with a jump. Rest fully: this is not a fitness circuit. If team training is hard that day, do the speed work first or leave it out.{fri}"
    else:
        when = "It's for fight camp, or any week that's mostly mat, pad and sparring work. In fight week, drop Wednesday's session and halve the sets on Monday." if ev == "fight" else f"It's set out for a Saturday {ev}, so move the days to suit yours and keep the heavier session at least 3 days before it."
        a = f"{WORDS[days]} short sessions a week to hold on to your strength and stay sharp. {when} No training to failure and no intensifiers in season."
        if days == 3: a += f" The third session is a 25-minute primer the day before the {ev}. Skip it if you feel flat."
    if has_cardio: a += " Conditioning is on the Cardio tab. Team training counts, so drop a session if you've already run hard."
    return f"{p['why']} {a}"


def T(name, summary, level, tags, notes, workouts, cardio_, weeks, athlete, location="Gym"):
    for i, w in enumerate(workouts): w = workouts[i] = {**w, "name": f"Day {i + 1}: {w['name']}"}
    return {"name": name, "summary": summary, "level": level, "location": location, "tags": tags,
            "body": {"notes": notes, "workouts": workouts, "cardio": cardio_, "week_notes": weeks, "athlete": athlete}}


SUM = {"off-season": "Build strength, size and a base of power.", "pre-season": "Turn strength into speed and power, with heavy lifts paired with jumps.", "in-season": "Short sessions that keep strength and speed around matches."}
groups = {"1_rugby_front_five": [], "2_rugby_back_row_scrum_half": [], "3_rugby_backs": [], "4_field_and_court_sports": [], "5_other_sports_any_sport": []}


def add_phases(key, label, p, plan, engine, tags, athlete):
    for phase, days, fn in plan:
        c = cardio(engine, phase, days)
        summary = f"{SUM[phase]} "
        if p["event"] != "match": summary = summary.replace("matches", {"game": "games", "fight": "fights", "race": "races"}[p["event"]])
        wk = [w.replace("Tough match", f"Tough {p['event']}") for w in WEEKS[phase]]
        groups[key].append(T(f"{label}, {phase}, {days} days", summary.strip(), "Intermediate", ["athlete"] + tags + [phase], phase_note(phase, days, p, bool(c)), fn(p), c, wk, {**athlete, "phase": phase}))


ALL6 = [("off-season", 3, off3), ("off-season", 4, off4), ("pre-season", 3, pre3), ("pre-season", 4, pre4), ("in-season", 2, in2), ("in-season", 3, in3)]
ONE3 = [("off-season", 3, off3), ("pre-season", 3, pre3), ("in-season", 2, in2)]
for i, (pos, p) in enumerate(RUGBY.items()):
    key = list(groups)[0 if i < 3 else 1 if i < 6 else 2]
    fwd = i < 5
    add_phases(key, f"Rugby {pos}", p, ALL6, ENGINE.get(pos, "back"), ["rugby", pos, "forward" if fwd else "back"], {"sport": "Rugby union", "position": pos})
for i, (sp, p) in enumerate(SPORTS.items()):
    add_phases(list(groups)[3 if i < 5 else 4], sp, p, ONE3, None if sp in NO_CARDIO else "loose" if sp == "Combat sports" else "back", [sp.lower()], {"sport": sp})

# ---------- any sport ----------
g = P(why="")
BLOCK_WEEKS = ["Find your weights and get the movements right.", "Same weights, better and faster reps.", "Add a little weight if every rep last week was clean.", "Easier week: one set fewer on each lift, then start again a little heavier."]


def any_sport(name, days, summary, level, tag, notes, workouts, location="Gym"):
    groups["5_other_sports_any_sport"].append(T(f"Athlete {name}, {days} days", summary, level, ["athlete", "any sport", tag], notes, workouts, None, BLOCK_WEEKS, {"sport": "Any"}, location))


any_sport("foundations", 2, "First gym programme for a sports player. Learn to jump, land, squat, hinge, push and pull.", "Beginner", "foundations",
          "New to the gym? Start here for 6 to 8 weeks. Learn each movement with light weights and stop 3 reps short of your limit. Landing well comes before jumping high.", [
    S(1, "Learn to squat and push", GYM_WARM, [jump("Drop landing", 3, 3, 60), e("Goblet squat", 3, 8, 10, rir=3, rest=90, wu=1, tempo="3-1-1-0"), e("Push-up", 3, 6, 12, rir=2, rest=75, note="Hands on a bench if you need to."), e("Seated cable row", 3, 10, 12, rir=2, rest=75), e("Glute bridge", 2, 10, 15, rir=2, rest=60, block="Robustness"), trunk("Hanging knee raise", 2)]),
    S(4, "Learn to hinge and pull", GYM_WARM, [jump("Countermovement jump", 3, 3, 60), e("Kettlebell deadlift", 3, 8, 10, rir=3, rest=90, wu=1, tempo="3-0-1-0"), assist("Lat pulldown", 3, 8, 12, 2, 75), assist("Step-up", 3, 8, 10, 3, 75), robust("Bodyweight calf raise", 2, 12, 15), carry("Farmer's walk", 1), trunk("Copenhagen plank", 2)])])
any_sport("foundations", 3, "First gym programme for a sports player, with sprinting. Learn to jump, land, lift and run fast.", "Beginner", "foundations",
          "New to the gym? Start here for 6 to 8 weeks. Learn each movement with light weights and stop 3 reps short of your limit. Landing well comes before jumping high, and good form comes before heavier weights.", [
    S(1, "Learn to squat and push", GYM_WARM, [jump("Drop landing", 3, 3, 60), e("Goblet squat", 3, 8, 10, rir=3, rest=90, wu=1, tempo="3-1-1-0"), e("Push-up", 3, 6, 12, rir=2, rest=75, note="Hands on a bench if you need to."), e("Seated cable row", 3, 10, 12, rir=2, rest=75), trunk("Hanging knee raise", 2)]),
    S(3, "Learn to hinge and pull", GYM_WARM, [jump("Countermovement jump", 3, 3, 60), e("Kettlebell deadlift", 3, 8, 10, rir=3, rest=90, wu=1, tempo="3-0-1-0"), assist("Lat pulldown", 3, 8, 12, 2, 75), assist("Dumbbell bench press", 3, 8, 12, 3, 75), trunk("Copenhagen plank", 2)]),
    S(5, "Sprint and single leg", FIELD_WARM, [sprint(("Sprint, 10 m", 3, 2, "About 90% effort for the first two weeks."), 120), jump("Broad jump", 2, 3, 60), assist("Step-up", 3, 8, 10, 3, 75), assist("Dumbbell Romanian deadlift", 3, 8, 10, 3, 75), robust("Face pull", 2, 12, 15), carry("Farmer's walk", 2)])])
any_sport("max strength", 3, "Heavy, low-rep lifting to raise your strength ceiling.", "Intermediate", "strength",
          "Run this for 4 to 6 weeks when strength is what's holding you back. Long rests, clean reps, 1 to 2 left in the tank. Never grind a rep to failure on the big lifts.", [
    S(1, "Heavy squat", GYM_WARM, [jump("Box jump", 2, 3), main("Barbell back squat", 5, 3, 5, "1-2", 210), main("Barbell bench press", 4, 3, 5, "1-2", 180), assist("Chest-supported dumbbell row", 3, 6, 10, 2), trunk("Hanging leg raise", 3)]),
    S(3, "Heavy deadlift", GYM_WARM, [jump("Broad jump", 2, 3), main("Trap bar deadlift", 4, 3, 5, "1-2", 210), main("Weighted pull-up", 4, 4, 6, "1-2", 180), assist("Seated dumbbell shoulder press", 3, 6, 10, 2), ham("Nordic curl", 2, 4, 6), trunk("Copenhagen plank", 2)]),
    S(5, "Squat and press volume", GYM_WARM, [main("Front squat", 4, 4, 6, 2, 180), main("Close-grip bench press", 3, 5, 7, 2, 150), main("Barbell row", 3, 5, 8, 2, 120), assist("Romanian deadlift", 3, 6, 8, 2, 120), carry("Farmer's walk", 2), trunk("Ab wheel rollout (kneeling)", 3)])])
any_sport("explosive power", 3, "Heavy lifts paired with jumps and throws, plus Olympic lifts.", "Intermediate", "power",
          "Run this for 4 weeks once you've a good strength base. Every rep is as fast as you can make it. Take the full rest: tired jumps train you to be slow.", [
    S(1, "Squat and jump", GYM_WARM, [power("Hang power clean", 4, 3), main("Barbell back squat", 4, 3, 4, 2, 0), contrast("Countermovement jump", 4, 3), ham("Seated leg curl", 2, 6, 10), trunk("Hanging leg raise", 3)]),
    S(3, "Push, pull and throw", UPPER_WARM, [power("Push press", 4, 3, 120), main("Barbell bench press", 3, 3, 5, 2, 0), contrast("Med ball chest pass", 3, 4), main("Weighted pull-up", 3, 4, 6, 2, 150), jump("Med ball rotational throw", 2, 4, 60), trunk("Landmine rotation", 3)]),
    S(5, "Hinge and bound", GYM_WARM, [power("Trap bar jump", 4, 3), main("Trap bar deadlift", 3, 3, 4, 2, 0), contrast("Broad jump", 3, 3), assist("Barbell step-up", 3, 5, 8, 2), ham("Nordic curl", 2, 4, 6), trunk("Copenhagen plank", 2)])])
any_sport("speed and acceleration", 3, "Two sprint days and the strength work that makes you faster.", "Intermediate", "speed",
          "Sprint fresh, rest fully and stop when you slow down. A good rule is about a minute's rest for every 10 m. If you haven't sprinted for a while, run at about 80 to 90% for the first two weeks.", [
    S(1, "Acceleration and squat", FIELD_WARM, [sprint(("Falling start sprint, 10 m", 2, 2, None)), sprint(("Resisted sprint (sled)", 3, 1, "10 to 20 m.")), main("Barbell back squat", 4, 3, 5, 2), assist("Barbell step-up", 3, 6, 8, 2), ham("Nordic curl", 2, 4, 6), trunk("Hanging leg raise", 3)]),
    S(3, "Upper body and power", UPPER_WARM, [jump("Med ball scoop toss (backwards)", 3, 4, 60), power("Push press", 3, 4, 120), main("Weighted pull-up", 3, 5, 8, 2, 120), assist("Incline dumbbell press", 3, 6, 10, 2), assist("One-arm dumbbell row", 3, 8, 10, 2), trunk("Cable woodchop", 3)]),
    S(5, "Top speed and hinge", FIELD_WARM, [sprint(("Flying sprint, 20 m", 4, 1, None), 180), jump("Alternate-leg bound", 2, 6), main("Trap bar deadlift", 3, 3, 5, 2), assist("Single-leg Romanian deadlift", 3, 6, 8, 2), robust("Single-leg calf raise", 2, 8, 12), trunk("Banded psoas march", 2)])])
any_sport("change of direction", 3, "Brake, turn and go. Side-to-side power, landing control and strong hips.", "Intermediate", "agility",
          "You can only turn as fast as you can stop, so braking and landing come first. Sink your hips, keep your knee in line with your toes, then go hard out of the turn.", [
    S(1, "Brake and squat", FIELD_WARM, [sprint(("Sprint and stop", 3, 2, None), 120), jump("Drop landing", 2, 3, 60), main("Front squat", 4, 4, 6, 2), assist("Lateral lunge", 3, 8, 10, 2), ham("Nordic curl", 2, 4, 6), trunk("Copenhagen plank", 2)]),
    S(3, "Upper body and rotation", UPPER_WARM, [jump("Med ball rotational throw", 3, 4, 60), main("Dumbbell bench press", 3, 6, 8, 2, 120), main("Weighted chin-up", 3, 5, 8, 2, 120), assist("Half-kneeling landmine press", 3, 8, 10, 2), assist("Single-arm cable row", 3, 8, 10, 2), trunk("Cable woodchop", 3)]),
    S(5, "Turn and go", FIELD_WARM, [sprint(("5-10-5 shuttle", 3, 1, None)), sprint(("Side shuffle to sprint", 2, 2, "One each way."), 120), jump("Lateral bound", 2, 3), main("Trap bar deadlift", 3, 4, 6, 2), assist("Bulgarian split squat", 3, 6, 8, 2), robust("Single-leg calf raise", 2, 8, 12), trunk("Hanging leg raise", 3)])])
sz = P(squat="Barbell back squat", hinge="Trap bar deadlift", single="Walking lunge", press2="Dips", press3="Incline dumbbell press", opener="Farmer's walk", why="")
any_sport("size and strength", 4, "Add useful size without losing your speed.", "Intermediate", "size",
          "For players who need to be bigger. Jumps and power lifts stay in so the size you add is quick. Eat enough to grow: this won't work in a calorie deficit.", off4(sz))
any_sport("no-gym speed and power", 3, "Sprints, jumps and bodyweight strength. All you need is a pitch or a park.", "Intermediate", "no gym",
          "No gym needed, just some grass and a sturdy bench or wall. Good for travel, half-term or the off-season. Sprint and jump fresh, rest fully, and stop when you slow down.", [
    S(1, "Acceleration and legs", FIELD_WARM, [sprint(("Sprint, 10 m", 3, 2, None), 120), jump("Broad jump", 3, 3), assist("Split squat (bodyweight)", 3, 10, 15, 2, 60), e("Push-up", 3, 8, 15, rir=2, rest=60), ham("Nordic curl", 2, 4, 6), trunk("Lying leg raise", 3, 10, 15)]),
    S(3, "Change of direction and upper body", FIELD_WARM, [sprint(("5-10-5 shuttle", 3, 1, None), 120), jump("Lateral bound", 3, 3), jump("Explosive push-up", 3, 4), assist("Pike push-up", 3, 6, 10, 2, 75), carry("Bear crawl", 2), trunk("Mountain climber", 2, 20, 30)]),
    S(5, "Top speed and hips", FIELD_WARM, [sprint(("Flying sprint, 20 m", 4, 1, None), 180), jump("Single-leg hop and stick", 2, 3), assist("Lateral lunge", 3, 8, 12, 2, 60), assist("Single-leg glute bridge", 3, 10, 15, 2, 60), robust("Single-leg calf raise", 2, 12, 15), trunk("V-up", 3, 8, 12)])], "Any")

# "Each side" on names the shared set doesn't hold
for ts in groups.values():
    for t in ts:
        for w in t["body"]["workouts"]:
            for x in w["exercises"]:
                n = x["exercise"]
                if n in ("Split squat (bodyweight)", "Single-leg glute bridge") and "notes" not in x: x["notes"] = NOTE["side"]
                if n == "Scrum position hold" and x["block"] == "Speed":  # listed with the sprints, but it's a hold
                    x.update(block="Strength", reps_type="time", reps_min=15, reps_max=15, rest_seconds=90, notes="Push hard with a flat back, hips level with your shoulders. A heavy sled, scrum machine or solid wall.")
                if x["block"] == "Speed" and any(k in n for k in ("jump", "bound", "hop", "push-up")):
                    x["block"], x["notes"] = "Power", " ".join(y for y in [NOTE["jump"] if "push-up" not in n else None, x["notes"].replace(NOTE["sprint"], "").strip()] if y)


# ---------- write the files ----------
def q(s): return "'" + s.replace("'", "''") + "'"
D = "$" + "j$"
HERE = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(HERE, "..", "0098_sports_programmes")
os.makedirs(out, exist_ok=True)
md, stats = ["# Sports athlete programmes\n"], []
for i, (key, ts) in enumerate(groups.items(), 1):
    rows = []
    for t in ts:
        md.append(f"\n## {t['name']}\n\n{t['body']['notes']}\n")
        for w in t["body"]["workouts"]:
            n = sum(x["work_sets"] for x in w["exercises"] if x["block"] != "Trunk")
            stats.append((n, t["name"], w["name"]))
            md.append(f"\n**{DAYS[w['weekdays'][0] - 1]}, {w['name']}** ({n} working sets)\n")
            for x in w["exercises"]:
                r = f"{x['reps_min']} s" if x["reps_type"] == "time" else str(x["reps_min"]) if x["reps_min"] == x["reps_max"] else f"{x['reps_min']}-{x['reps_max']}"
                md.append(f"- {'+ ' if x.get('linked_to_previous') else ''}{x['block']}: {x['exercise']} {x['work_sets']} x {r}" + (f", {x['effort_value']} RIR" if "effort_value" in x else "") + (f" [{x['intensifier']['type']}]" if "intensifier" in x else ""))
        c = t["body"]["cardio"]
        if c: md.append("\nConditioning: " + "; ".join(f"{DAYS[s['day'] - 1]} {s['kind']} " + (f"{s['iv_rounds']} x {s['iv_work']} s on, {s['iv_rest']} s off" if s["mode"] == "intervals" else f"{s['minutes']} min easy") for s in c["sessions"]) + "\n")
        body = json.dumps(t["body"], ensure_ascii=False, separators=(",", ":"))
        rows.append(f"({q(t['name'])}, {q(t['summary'])}, {q(t['level'])}, {q(t['location'])}, {q('{' + ','.join(json.dumps(x) for x in t['tags']) + '}')}, {D}{body}{D}::jsonb)")
    sql = (f"-- 0098 sports programmes, part {i} of {len(groups)}: {len(ts)} templates. Run migrations/0098_sports_exercises.sql first.\n"
           "-- Loads into Library, Programmes. Safe to run twice: a template you already have (or have edited) is left alone.\n"
           "insert into public.templates (kind, name, summary, goal, level, location, audience, competitor, tags, body, coach_id)\n"
           f"select 'training', v.name, v.summary, {q(GOAL)}, v.level, v.location, 'any', 'any', v.tags::text[], v.body, c.id\n"
           "from (select id from public.coaches where is_owner) c\ncross join (values\n" + ",\n".join(rows) + "\n) as v(name, summary, level, location, tags, body)\n"
           "where not exists (select 1 from public.templates t where t.kind = 'training' and t.name = v.name and t.coach_id = c.id);\n")
    open(os.path.join(out, f"0098_{key}.sql"), "w").write(sql)
open(os.path.join(HERE, "..", "sports_programmes_review.md"), "w").write("\n".join(md) + "\n")

arr = lambda s: "'{" + s + "}'::text[]"
ex_rows = [f"  ({q(n)}, {q(m)}, '{{{k}}}'::text[], {D}{json.dumps({'setup': su, 'steps': st, 'cues': cu, 'mistake': mi}, ensure_ascii=False)}{D}::jsonb, {arr(a)}, {arr(b)})" for n, m, k, su, st, cu, mi, a, b in EX]
open(os.path.join(HERE, "..", "..", "migrations", "0098_sports_exercises.sql"), "w").write(
    "-- 0098: exercises for the sports athlete programmes: sprints, footwork, jumps, throws, power lifts and neck work,\n"
    "-- each with its how-to guide. Safe to run twice: anything already in the Library keeps its own details.\n"
    "-- Run this first, then the five files in supabase/templates/0098_sports_programmes/.\n"
    "insert into public.exercises (name, muscle, equipment, guide, muscles_main, muscles_also) values\n" + ",\n".join(ex_rows) + "\non conflict do nothing;\n")
names = {x["exercise"] for ts in groups.values() for t in ts for w in t["body"]["workouts"] for x in w["exercises"]} | {m["name"] for w in (FIELD_WARM, GYM_WARM, UPPER_WARM) for m in w["moves"]}
json.dump(sorted(names), open("/tmp/sports_names.json", "w"))
over = [s for s in stats if s[0] > TODAY_CAP]
print(sum(map(len, groups.values())), "programmes,", len(stats), "sessions, sets max", max(stats)[0], "average", round(sum(s[0] for s in stats) / len(stats), 1), {k: len(v) for k, v in groups.items()})
assert not over, over[:10]
assert all(len(t["summary"]) <= 300 and len(t["name"]) <= 80 for ts in groups.values() for t in ts)
assert "—" not in "\n".join(md)
