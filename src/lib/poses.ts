// Stage photo poses per federation and class, worded as each federation's own rulebook words them
// (researched 30 Nov 2026; sources listed in the project notes, pose-names-by-federation.md).
// Where a federation doesn't publish a class, the IFBB list is used. Adam can edit any client's list.

type Lists = Partial<Record<string, string[]>>;

const MANDATORIES = ["Front double biceps", "Front lat spread", "Side chest", "Back double biceps", "Back lat spread", "Side triceps", "Abdominals and thigh"];

/* IFBB (amateur): every turn is to the right. */
const IFBB_TURNS = ["Front position", "Quarter turn right (left side)", "Quarter turn back", "Quarter turn right (right side)"];
const IFBB: Lists = {
  Bikini: IFBB_TURNS,
  Wellness: IFBB_TURNS,
  Figure: IFBB_TURNS,
  Fitness: IFBB_TURNS,
  "Men's physique": IFBB_TURNS,
  "Women's physique": [...IFBB_TURNS, "Front double biceps", "Side chest", "Back double biceps", "Side triceps"],
  "Classic physique": [...IFBB_TURNS, "Front double biceps", "Side chest", "Back double biceps", "Abdominals and thigh", "Favourite classic pose"],
  Bodybuilding: [...IFBB_TURNS, ...MANDATORIES, "Most muscular"],
};

/* NPC and IFBB Pro League. */
const SIDES = ["Front", "Left side", "Back", "Right side"];
const NPC: Lists = {
  Bikini: ["Front stance", "Back stance"],
  Wellness: ["Front", "Quarter turn right", "Rear", "Quarter turn (right side)"],
  Figure: SIDES,
  Fitness: SIDES,
  "Men's physique": ["Front", "Back"],
  "Women's physique": [...SIDES, "Front double biceps", "Back double biceps", "Side triceps", "Side chest", "Front abdominals and thighs"],
  "Classic physique": [...SIDES, "Front double biceps", "Side chest", "Back double biceps", "Abdominals and thighs", "Favourite classic pose"],
  Bodybuilding: [...SIDES, "Front double biceps", "Front lat spread", "Side chest", "Back double biceps", "Back lat spread", "Side triceps", "Abdominals and thighs", "Most muscular"],
};

/* PCA: quarter turns to the right. */
const PCA_TURNS = ["Front", "Left side", "Rear", "Right side"];
const PCA_BB = ["Front double bicep", "Front lat spread", "Side chest", "Side tricep", "Rear double bicep", "Rear lat spread", "Abdominals and thigh", "Most muscular"];
const PCA: Lists = {
  Bikini: PCA_TURNS,
  Wellness: PCA_TURNS,
  Figure: ["Front, hands overhead", "Left side pose of choice", "Rear, arms overhead", "Right side pose of choice"],
  Fitness: ["Front, hands overhead", "Left side pose of choice", "Rear, arms overhead", "Right side pose of choice"],
  "Men's physique": ["Front, arms overhead", "Left side, hand behind head", "Rear, arms overhead", "Right side, hand behind head", "Front abdominals"],
  "Classic physique": [...PCA_TURNS, ...PCA_BB, "Classical pose of your choice"],
  Bodybuilding: [...PCA_TURNS, ...PCA_BB],
};

/* NABBA: quarter turns to the right; the comparison poses in the order they're called. */
const NABBA_TURNS = ["Front", "Left side", "Back", "Right side"];
const NABBA_BB = ["Abs and thighs", "Lat spread", "Front double bicep", "Side chest", "Side tricep", "Rear lat spread", "Rear double bicep", "Most muscular"];
const NABBA: Lists = {
  Figure: ["Front, hands above head", "Left side pose", "Back, hands above head", "Right side pose", "Favourite pose"],
  "Women's physique": [...NABBA_TURNS, "Front double biceps", "Side chest", "Side tricep", "Rear double biceps", "Abs and thighs"],
  "Classic physique": [...NABBA_TURNS, ...NABBA_BB],
  Bodybuilding: [...NABBA_TURNS, ...NABBA_BB],
};

/* WNBF: quarter turns to the right. */
const WNBF_SYM = ["Front symmetry", "Side symmetry", "Rear symmetry"];
const WNBF: Lists = {
  Bikini: ["Face front", "Quarter turn right (side)", "Face back", "Quarter turn right (other side)"],
  Figure: ["Face front", "Side pose", "Rear pose"],
  "Men's physique": ["Front pose", "Side pose", "Back pose"],
  "Women's physique": ["Face front", "Side pose", "Rear pose", "Front double biceps", "Side chest", "Side triceps", "Rear double biceps", "Front abdominal pose"],
  "Classic physique": [...WNBF_SYM, "Asymmetrical front double biceps", "Side chest", "Classic side triceps", "Rear double biceps", "Abdominals and thighs", "Classic pose of choice"],
  Bodybuilding: [...WNBF_SYM, "Front double biceps", "Front lat spread", "Side chest", "Side triceps", "Rear double biceps", "Rear lat spread", "Abdominal and thighs", "Most muscular"],
};

/* ICN (Australia rules; other countries can differ a little). */
const ICN_TURNS = ["Front pose", "Side pose", "Back pose", "Opposite side pose"];
const ICN_FIGURE = [...ICN_TURNS, "Front double bicep", "Side chest", "Side tricep", "Back double bicep", "Abs and thighs"];
const ICN: Lists = {
  Bikini: ICN_TURNS,
  Wellness: ICN_TURNS,
  Fitness: ICN_TURNS,
  Figure: ICN_FIGURE,
  "Women's physique": ICN_FIGURE,
  "Men's physique": [...ICN_TURNS, "Front bicep pose", "Side chest pose", "Side tricep pose", "Rear bicep pose", "Abdominal pose"],
  "Classic physique": [...ICN_TURNS, "Front double bicep", "Side chest (classic)", "Side tricep (classic)", "Rear classic bicep pose", "Abdominal pose", "Classic pose of your choosing"],
  Bodybuilding: [...ICN_TURNS, "Front double biceps", "Front lat spread", "Side chest", "Side tricep", "Rear double bicep", "Rear lat spread", "Abdominal and thigh", "Most muscular"],
};

/* UKDFBA (2026 rules). Figure = toned figure; women's physique = trained figure (formerly physique). */
const UKDFBA_TURNS = ["Front", "Left side", "Rear", "Right side"];
const UKDFBA_FIGURE = [...UKDFBA_TURNS, "Front double biceps (open hands)", "Side chest", "Side tricep", "Back double biceps (open hands)"];
const UKDFBA: Lists = {
  Bikini: ["Front pose", "Left side", "Back pose", "Right side"],
  Wellness: ["Front pose", "Left side", "Back pose", "Right side"],
  "Men's physique": ["Front pose", "Left side", "Back pose", "Right side"],
  Figure: UKDFBA_FIGURE,
  Fitness: UKDFBA_FIGURE,
  "Women's physique": [...UKDFBA_FIGURE, "Abdominals and thigh"],
  "Classic physique": [...UKDFBA_TURNS, "Front double biceps (classic style)", "Side chest", "Back double biceps (classic style)", "Abdominals and thighs", "Classic pose of choice"],
  Bodybuilding: [...UKDFBA_TURNS, "Front double biceps", "Front lat spread", "Side chest", "Side triceps", "Rear double biceps", "Rear lat spread", "Abdominals and thighs", "Most muscular"],
};

/** Sign-up federation to rulebook. UKBFF and "Other" use the IFBB list. */
const BY_FEDERATION: Record<string, Lists> = { NPC, "IFBB Pro League": NPC, PCA, NABBA, WNBF, ICN, UKDFBA };

/** The stage poses for a federation and class, falling back to IFBB for anything the federation doesn't publish. */
export function stagePoses(federation: string | null | undefined, division: string | null | undefined): string[] {
  if (!division) return [];
  return (federation ? BY_FEDERATION[federation]?.[division] : undefined) ?? IFBB[division] ?? [];
}

