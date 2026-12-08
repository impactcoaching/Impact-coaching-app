// "Swap exercise" on a workout: the closest alternatives from the library.

type Ex = { id: string; name: string; muscle: string; equipment?: string[] | null; has_demo?: boolean };

/** Movement patterns, so a press is swapped for a press and a row for a row. Order matters: more specific first. */
const MOVES: [string, RegExp][] = [
  ["hip thrust", /hip thrust|glute bridge|bridge/i],
  ["rdl", /romanian|rdl|stiff[- ]?leg|good morning/i],
  ["deadlift", /deadlift/i],
  ["leg curl", /leg curl|hamstring curl|nordic/i],
  ["leg extension", /leg extension/i],
  ["split squat", /split squat|lunge|step[- ]?up/i],
  ["squat", /squat|leg press|hack/i],
  ["kickback", /kickback|abduct/i],
  ["calf", /calf/i],
  ["pulldown", /pulldown|pull[- ]?down|pull[- ]?up|chin[- ]?up/i],
  ["pullover", /pullover|straight[- ]arm/i],
  ["rear delt", /rear delt|reverse fly|face pull/i],
  ["lateral", /lateral|side raise|upright row/i],
  ["row", /row/i],
  ["fly", /fly|flye|pec deck|crossover/i],
  ["overhead press", /overhead|shoulder press|military|arnold/i],
  ["press", /press|push[- ]?up|dip/i],
  ["triceps", /pushdown|press[- ]?down|skull|tricep|french/i],
  ["curl", /curl/i],
  ["shrug", /shrug/i],
  ["crunch", /crunch|sit[- ]?up|raise|ab wheel|woodchop/i],
];

const moveOf = (name: string) => MOVES.find(([, re]) => re.test(name))?.[0] ?? null;

/**
 * The best alternatives for an exercise: same muscle group, same movement first,
 * preferring different kit (the usual reason to swap is the kit being busy), then ones with a demo.
 * Anything already in the session is left out.
 */
export function swapOptions<T extends Ex>(ex: Ex, library: T[], inSession: Set<string>, count = 2): T[] {
  const move = moveOf(ex.name);
  const kit = ex.equipment ?? [];
  const score = (e: T) => {
    let s = 0;
    if (move && moveOf(e.name) === move) s += 10;
    const k = e.equipment ?? [];
    if (kit.length && k.length && !k.some((x) => kit.includes(x))) s += 2;
    if (e.has_demo) s += 1;
    return s - e.name.length / 100;
  };
  return library
    .filter((e) => e.id !== ex.id && e.muscle === ex.muscle && !inSession.has(e.id) && e.name.toLowerCase() !== ex.name.toLowerCase())
    .sort((a, b) => score(b) - score(a))
    .slice(0, count);
}
