/** Gym classes clients can log. Names are plain text only: no logos, no brand styling. */

export const CLASS_TYPES = [
  { value: "cardio", label: "Cardio" },
  { value: "weights", label: "Weights" },
  { value: "core", label: "Core" },
  { value: "recovery", label: "Recovery" },
] as const;
export type ClassType = (typeof CLASS_TYPES)[number]["value"];
export const isClassType = (v: unknown): v is ClassType => CLASS_TYPES.some((t) => t.value === v);
export const classTypeLabel = (v: string | null | undefined) => CLASS_TYPES.find((t) => t.value === v)?.label ?? "";

/** [name, type, other words people search for] */
type Entry = [string, ClassType, string?];
export type ClassGroup = { group: string; classes: { name: string; type: ClassType; alias?: string }[] };

const g = (group: string, list: Entry[]): ClassGroup => ({ group, classes: list.map(([name, type, alias]) => ({ name, type, alias })) });

export const CLASS_GROUPS: ClassGroup[] = [
  g("Les Mills", [
    ["BODYPUMP", "weights", "pump barbell"],
    ["BODYCOMBAT", "cardio", "combat martial arts kick"],
    ["BODYATTACK", "cardio", "attack"],
    ["BODYSTEP", "cardio", "step"],
    ["BODYJAM", "cardio", "dance jam"],
    ["BODYBALANCE", "recovery", "balance yoga tai chi bodyflow"],
    ["RPM", "cardio", "spin cycle bike"],
    ["SPRINT", "cardio", "bike hiit"],
    ["LES MILLS CORE", "core", "cxworx cx works abs"],
    ["LES MILLS TONE", "weights", "tone"],
    ["LES MILLS SHAPES", "weights", "shapes"],
    ["GRIT Strength", "weights", "grit hiit"],
    ["GRIT Cardio", "cardio", "grit hiit plyo"],
    ["GRIT Athletic", "cardio", "grit hiit athletic"],
    ["LES MILLS DANCE", "cardio", "dance"],
    ["LES MILLS PILATES", "core", "pilates"],
    ["LES MILLS REFORMER", "core", "reformer pilates"],
    ["LES MILLS YOGA", "recovery", "yoga"],
    ["CONQUER", "cardio", "boxing combat"],
    ["THE TRIP", "cardio", "bike cycle immersive"],
    ["CEREMONY HYROX", "cardio", "hyrox ceremony"],
  ]),
  g("City Fitness", [
    ["Group Power", "weights", "power barbell pump"],
    ["Group Fight", "cardio", "fight combat boxing"],
    ["Group Ride", "cardio", "ride spin cycle bike"],
    ["Group Core", "core", "core abs hard core"],
    ["Group Centergy", "recovery", "centergy yoga pilates"],
    ["Group Blast", "cardio", "blast step"],
    ["Group Groove", "cardio", "groove dance"],
    ["Group Active", "weights", "active"],
    ["LitePace", "cardio", "litepace low impact"],
    ["R30", "cardio", "ride spin cycle bike"],
    ["HITT", "cardio", "high intensity team training hiit"],
  ]),
  g("Everyday classes", [
    ["Spin", "cardio", "cycle bike indoor cycling"],
    ["HIIT", "cardio", "high intensity interval"],
    ["Circuits", "cardio", "circuit training"],
    ["Bootcamp", "cardio", "boot camp"],
    ["Boxing", "cardio", "boxfit"],
    ["Kickboxing", "cardio", "kick"],
    ["Step", "cardio", "step aerobics"],
    ["Aerobics", "cardio", "aerobic"],
    ["Zumba", "cardio", "dance latin"],
    ["Dance fitness", "cardio", "dance"],
    ["Aqua aerobics", "cardio", "aqua swim pool water"],
    ["Rowing class", "cardio", "row rower"],
    ["Treadmill class", "cardio", "run running"],
    ["Hybrid fitness racing", "cardio", "hyrox functional"],
    ["Barbell class", "weights", "pump barbell"],
    ["Strength class", "weights", "strength weights"],
    ["Kettlebells", "weights", "kettlebell kb"],
    ["Functional fitness", "weights", "functional crossfit"],
    ["Legs, bums and tums", "weights", "lbt legs bums tums glutes"],
    ["Body conditioning", "weights", "conditioning"],
    ["Abs and core", "core", "abs core"],
    ["Pilates", "core", "mat pilates"],
    ["Reformer Pilates", "core", "reformer"],
    ["Barre", "core", "ballet"],
    ["Yoga", "recovery", "vinyasa hatha flow"],
    ["Hot yoga", "recovery", "bikram hot"],
    ["Yin yoga", "recovery", "yin"],
    ["Stretch and mobility", "recovery", "stretch mobility flexibility"],
  ]),
];

/** Type for a known class name, if it's on the list. */
export function knownClassType(name: string): ClassType | null {
  const n = name.trim().toLowerCase();
  for (const grp of CLASS_GROUPS) for (const c of grp.classes) if (c.name.toLowerCase() === n) return c.type;
  return null;
}

/** Forgiving search: every word typed must appear in the name, type or the other words people use. */
export function matchesClass(c: { name: string; type: string; alias?: string }, q: string) {
  const words = q.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${c.name} ${c.type} ${c.alias ?? ""}`.toLowerCase().replace(/[^a-z0-9 ]/g, " ");
  return words.every((w) => hay.includes(w));
}
