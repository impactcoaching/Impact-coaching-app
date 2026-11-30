# Off-season (growing) version of a class programme session. Adam, 1 Dec 2026 NZ:
#  - the big lifts (the ones with warm-up sets) move to 6 to 10 reps with longer rest, so the weight keeps going up
#  - intensifiers stay: off-season clients have the food and energy to use them well
#  - no more than 15 working sets a workout, about 12 on average. Abs sets don't count.
import re

ABS_RE = re.compile(r"(crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop)", re.I)


def abs_ex(e):
    return bool(ABS_RE.search(e["name"]))


def grow(exs):
    out = []
    for e in exs:
        e = dict(e)
        if abs_ex(e):
            pass
        elif e["w"] > 0:
            # Heavy basics: 6 to 10 (5 to 8 for lifts already kept low, like deadlifts), longer rest.
            e["lo"], e["hi"] = (5, 8) if e["hi"] <= 6 else (6, 10)
            if e["rest"]:
                e["rest"] = max(e["rest"] + 30, 150 if e["w"] >= 2 else 120)
        elif e["rest"]:
            e["rest"] += 15
        out.append(e)
    return out


def cap(exs):
    """Growing needs fewer exercises done properly rather than lots of twos:
    1. More than 6 exercises (abs aside): drop the last one of the longest block until there are 6.
    2. Take a set off the exercise with the most (the later one on a tie) until the session is at 12 working sets.
       The first lift keeps at least 3 sets, everything else at least 2.
    3. Never more than 15: if it still is, drop the last exercise of the longest block (never the first lift)."""
    exs = [dict(e) for e in exs]

    def main():
        return [i for i, e in enumerate(exs) if not abs_ex(e)]

    def drop_one():
        idx = main()[1:]
        if not idx:
            return False
        sizes = {}
        for i in main():
            sizes[exs[i].get("block", 0)] = sizes.get(exs[i].get("block", 0), 0) + 1
        big = max(sizes.values())
        b = [i for i in idx if sizes[exs[i].get("block", 0)] == big][-1]
        if b + 1 < len(exs) and exs[b + 1]["ss"] and not exs[b]["ss"]:
            exs[b + 1]["ss"] = False
        del exs[b]
        return True

    while len(main()) > 6 and drop_one():
        pass
    first = main()[0] if main() else None
    while True:
        total = sum(exs[i]["s"] for i in main())
        best, best_s = None, 0
        for i in main():
            floor = 3 if i == first else 2
            if exs[i]["s"] > floor and exs[i]["s"] >= best_s:
                best, best_s = i, exs[i]["s"]
        if total <= 12 or best is None:
            break
        exs[best]["s"] -= 1
    while sum(exs[i]["s"] for i in main()) > 15 and drop_one():
        pass
    return exs
