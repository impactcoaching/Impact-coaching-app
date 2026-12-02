import { COACH_NAME } from "@/lib/brand";
// Lists used by the sign-up form and the coach screens.

export const EQUIPMENT = {
  db: "Dumbbells",
  barbell: "Barbell and plates",
  kb: "Kettlebells",
  rack: "Squat rack",
  smith: "Smith machine",
  bench: "Flat bench",
  adjbench: "Adjustable bench",
  pullup: "Pull-up bar",
  dip: "Dip station",
  legpress: "Leg press",
  hacksquat: "Hack squat",
  pendulum: "Pendulum squat",
  legext: "Leg extension",
  legcurl: "Leg curl",
  hipthrust: "Hip thrust machine",
  abductor: "Hip abductor and adductor",
  glutekick: "Glute kickback machine",
  calf: "Calf raise machine",
  chestpress: "Chest press",
  pecdeck: "Pec deck",
  shpress: "Shoulder press",
  pulldown: "Lat pulldown",
  rowmachine: "Seated row machine",
  assist: "Assisted pull-up machine",
  backext: "Back extension bench",
  cable: "Cable stack",
  bands: "Resistance bands",
  treadmill: "Treadmill",
  stairs: "Stair climber",
  bike: "Exercise bike",
  rower: "Rower",
  crosstrainer: "Cross trainer",
} as const;

/** Muscle groups for the exercise library. */
export const MUSCLES = ["Quads", "Hamstrings", "Glutes", "Chest", "Back", "Shoulders", "Biceps", "Triceps", "Forearms", "Core", "Calves", "Cardio", "Full body", "Mobility"];

export type EquipmentKey = keyof typeof EQUIPMENT;
export const ALL_EQUIPMENT = Object.keys(EQUIPMENT) as EquipmentKey[];

/** The kit list in groups, so it's quick to tick on a phone. Every key appears once. */
export const EQUIPMENT_GROUPS: { label: string; keys: EquipmentKey[] }[] = [
  { label: "Free weights and benches", keys: ["db", "barbell", "kb", "rack", "bench", "adjbench", "bands"] },
  { label: "Leg and glute machines", keys: ["legpress", "hacksquat", "pendulum", "smith", "legext", "legcurl", "hipthrust", "abductor", "glutekick", "calf", "backext"] },
  { label: "Upper body machines", keys: ["chestpress", "pecdeck", "shpress", "pulldown", "rowmachine", "assist"] },
  { label: "Cables and bars", keys: ["cable", "pullup", "dip"] },
  { label: "Cardio", keys: ["treadmill", "stairs", "bike", "rower", "crosstrainer"] },
];

/** Kit an exercise needs that a gym doesn't have. An adjustable bench lies flat, so it covers a flat bench. */
export function missingKit(needs: readonly string[], kit: readonly string[]): string[] {
  return needs.filter((k) => !kit.includes(k) && !(k === "bench" && kit.includes("adjbench")));
}

export const GYM_PRESETS: Record<"big" | "small" | "home" | "none", { label: string; hint: string; kit: EquipmentKey[] }> = {
  big: { label: "Big commercial gym", hint: "Most machines, cables and free weights", kit: ALL_EQUIPMENT },
  small: {
    label: "Small or hotel gym",
    hint: "Dumbbells, a cable and a few machines",
    kit: ["db", "adjbench", "cable", "smith", "pulldown", "legpress", "treadmill", "bike"],
  },
  home: { label: "Home", hint: "Dumbbells, bands, maybe a bench", kit: ["db", "adjbench", "bands", "pullup"] },
  none: { label: "Start from scratch", hint: "Tick what you have", kit: [] },
};

/** Main goal, one only. "health" is no longer offered at sign-up (it joined "performance") but older clients may have it. */
export const GOALS = [
  { value: "fat_loss", label: "Lose fat", hint: "Drop body fat and keep your muscle" },
  { value: "leaner", label: "Get leaner", hint: "Lose a little fat and look more defined" },
  { value: "muscle", label: "Build muscle", hint: "Add size and fill out" },
  { value: "performance", label: "Get stronger and fitter", hint: "Lift more and feel fitter day to day" },
  { value: "competition", label: "Compete on stage", hint: "Bikini, wellness, physique and more" },
  { value: "health", label: "Get fitter and healthier", hint: "", retired: true },
] as const;

/** Optional areas a non-competitor wants to improve most (up to two), picked on the body figure at sign-up.
 *  Their exercises get one extra set (Arms means Biceps, Triceps and Forearms); Arms also adds the Arm blaster. Muscle mapping lives in 0027_focus_areas.sql. */
export const FOCUS_AREAS = [
  { value: "shoulders", label: "Shoulders" },
  { value: "chest", label: "Chest" },
  { value: "back", label: "Back" },
  { value: "arms", label: "Arms" },
  { value: "abs", label: "Abs" },
  { value: "glutes", label: "Glutes" },
  { value: "legs", label: "Thighs" },
  { value: "calves", label: "Calves" },
] as const;
export const MAX_FOCUS_AREAS = 2;

/** Where a competitor is in their year (0042). Picks the prep or off-season version of their class programme. */
export const COMP_PHASES = [
  { value: "prep", label: "In prep", hint: "Getting ready for a show" },
  { value: "offseason", label: "Off-season", hint: "Growing and improving" },
] as const;
export type CompPhase = (typeof COMP_PHASES)[number]["value"];

export const FEDERATIONS = ["PCA", "UKBFF", "NPC", "IFBB Pro League", "NABBA", "WNBF", "ICN", "UKDFBA", "Other"] as const;
export const DIVISIONS = [
  "Bikini",
  "Wellness",
  "Figure",
  "Fitness",
  "Women's physique",
  "Men's physique",
  "Classic physique",
  "Bodybuilding",
  "Other",
] as const;

/** The class programme set for a sign-up class. Fitness trains like figure; bodybuilding splits by sex. */
export function programmeClass(division: string | null | undefined, sex: string | null | undefined): string | null {
  if (!division) return null;
  if (division === "Bodybuilding") return sex === "female" ? "Women's bodybuilding" : sex === "male" ? "Men's bodybuilding" : null;
  if (division === "Fitness") return "Figure";
  return CLASS_FOCUS[division] ? division : null;
}

/** The 5 focus areas for each class programme set (template names are "Class: Focus, N days"). */
export const CLASS_FOCUS: Record<string, string[]> = {
  Bikini: ["Glutes", "Glute-ham tie-in", "Shoulder caps", "Back width", "Abs and waist"],
  Wellness: ["Glutes", "Quads", "Hamstrings and tie-in", "Shoulders", "Abs and waist"],
  Figure: ["Shoulders", "Back width", "Glutes and hamstrings", "Quads", "Abs and waist"],
  "Women's physique": ["Back", "Shoulders", "Arms", "Legs", "Abs and waist"],
  "Women's bodybuilding": ["Back", "Shoulders", "Quads", "Glutes and hamstrings", "Abs and waist"],
  "Men's physique": ["Upper chest", "Shoulder width", "Back width", "Arms", "Abs and upper back detail"],
  "Classic physique": ["Chest", "Back width", "Quad sweep", "Arms", "Abs and waist"],
  "Men's bodybuilding": ["Back", "Chest", "Legs", "Arms", "Abs and waist"],
};

export const EXPERIENCE = [
  { value: "new", label: "New to training" },
  { value: "some", label: "Under 2 years" },
  { value: "solid", label: "2 to 5 years" },
  { value: "veteran", label: "Over 5 years" },
] as const;

export const NUTRITION_STYLES = [
  { value: "plan", label: "A meal plan to follow" },
  { value: "macros", label: "Macros I log myself" },
  { value: "portions", label: "Hand portions, no weighing" },
  { value: "unsure", label: `Not sure, ${COACH_NAME} can decide` },
] as const;

/** How a client eats (sign-up, Dietary requirements). Picks their plan style and what Swap suggests. */
export const EATS = [
  { value: "everything", label: "Everything", sub: "Meat, fish, the lot" },
  { value: "pescatarian", label: "Pescatarian", sub: "Fish, no meat" },
  { value: "vegetarian", label: "Vegetarian", sub: "No meat or fish" },
  { value: "vegan", label: "Vegan", sub: "No animal products" },
] as const;
export type Eats = (typeof EATS)[number]["value"];

/** Allergies and intolerances clients can tap. Swap never suggests a food tagged with one they picked. */
export const ALLERGIES = [
  { value: "dairy", label: "Dairy" },
  { value: "lactose", label: "Lactose" },
  { value: "gluten", label: "Gluten" },
  { value: "coeliac", label: "Coeliac" },
  { value: "nuts", label: "Nuts" },
  { value: "peanuts", label: "Peanuts" },
  { value: "eggs", label: "Eggs" },
  { value: "shellfish", label: "Shellfish" },
  { value: "fish", label: "Fish" },
  { value: "soya", label: "Soya" },
] as const;
export type Allergy = (typeof ALLERGIES)[number]["value"];

export const COUNTRIES = [
  { value: "UK", label: "United Kingdom" },
  { value: "NZ", label: "New Zealand" },
  { value: "AU", label: "Australia" },
  { value: "US", label: "United States" },
  { value: "IE", label: "Ireland" },
  { value: "other", label: "Somewhere else" },
] as const;

// Health screening, based on the widely used PAR-Q questions.
// serious: a yes waits for Adam's OK before an auto-given plan (self-guided, trials). The others tick "fit to train" (0044).
export const SCREENING = [
  { key: "heart", q: "Has a doctor ever said you have a heart condition or high blood pressure?", serious: true },
  { key: "chest_pain", q: "Do you get chest pain at rest, in daily life, or when you exercise?", serious: true },
  { key: "dizzy", q: "Have you lost your balance from dizziness, or lost consciousness, in the last 12 months?", serious: true },
  { key: "condition", q: "Do you have any other long-term medical condition, such as diabetes?", serious: false },
  { key: "medication", q: "Do you take any prescribed medication for a long-term condition?", serious: false },
  { key: "joints", q: "Do you have a bone, joint or soft tissue problem that could get worse with exercise?", serious: false },
  { key: "pregnant", q: "Are you pregnant, or have you given birth in the last 12 months?", serious: true },
  { key: "eating", q: "Have you ever had, or been treated for, an eating disorder?", serious: true },
] as const;

/** Sore areas. Auto-given programmes swap out exercises that load them (0044 injury_rules). */
export const INJURY_AREAS = [
  { value: "knees", label: "Knees", words: /knee/i },
  { value: "lower_back", label: "Lower back", words: /lower back|back pain|bad back|spine|disc|sciatica|lumbar/i },
  { value: "shoulders", label: "Shoulders", words: /shoulder|rotator/i },
  { value: "hips", label: "Hips", words: /\bhips?\b/i },
  { value: "wrists", label: "Wrists or elbows", words: /wrist|elbow/i },
] as const;

export const POLICY_VERSION = "2026-11-draft";
