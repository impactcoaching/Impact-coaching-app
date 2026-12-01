// Re-pick plan (coach): the templates that best fit a client's sign-up answers, ranked the same way auto-assign
// (assign_trial in 0042_competitor_phase.sql) picks one, with near misses after it.
import { programmeClass } from "@/lib/options";

export type RepickIntake = {
  sex: string | null;
  goal: string | null;
  competes: boolean | null;
  division: string | null;
  focus: string | null;
  comp_phase: string | null;
  days_per_week: number | null;
  train_days?: number[] | null;
  date_of_birth: string | null;
  height_cm: number | null;
  start_weight_kg: number | null;
  eats: string | null;
  dietary_needs: string | null;
};
export type Tpl = { id: string; name: string; summary: string | null; audience: string; competitor: string };
export type Pick = Tpl & { score: number; why: string[]; best?: boolean; current?: boolean };

const GYM_KIT = ["cable", "pulldown", "legpress", "legcurl"];
const CLASS_MAIN: Record<string, string> = {
  Bikini: "Glutes",
  Wellness: "Glutes",
  Figure: "Shoulders",
  "Women's physique": "Back",
  "Women's bodybuilding": "Back",
  "Men's physique": "Upper chest",
  "Classic physique": "Chest",
  "Men's bodybuilding": "Back",
};

export const wantDays = (i: RepickIntake) => Math.min(6, Math.max(3, i.train_days?.length || i.days_per_week || 3));
const daysOf = (name: string) => Number(/, (\d) days/.exec(name)?.[1] ?? 0);

export function nonCompGoal(goal: string | null) {
  return goal === "fat_loss" ? "Fat loss" : goal === "health" || goal === "performance" ? "Strength and fitness" : "Build muscle";
}

/** Programmes, best first. `current` is the template name of what they have now. */
export function rankProgrammes(list: Tpl[], i: RepickIntake, kit: string[], current: string | null, n = 5): Pick[] {
  const days = wantDays(i);
  const home = !GYM_KIT.every((k) => kit.includes(k));
  const cls = i.competes ? programmeClass(i.division, i.sex) : null;
  const off = i.comp_phase === "offseason";
  const out: Pick[] = [];
  for (const t of list) {
    if (/^Arm blaster/.test(t.name)) continue;
    if (t.audience !== "any" && i.sex && t.audience !== i.sex) continue;
    const why: string[] = [];
    let score = 0;
    const d = daysOf(t.name);
    if (d === days) {
      score += 4;
      why.push(`${d} days`);
    } else if (d && Math.abs(d - days) === 1) score += 1;
    if (cls) {
      if (t.competitor === "no") continue;
      const isOff = t.name.startsWith(`${cls} off-season: `);
      if (isOff || t.name.startsWith(`${cls}: `)) {
        score += isOff === off ? 6 : 3;
        why.push(isOff ? `${cls} off-season` : `${cls} prep`);
        const focus = i.focus || CLASS_MAIN[cls];
        if (focus && t.name.includes(`: ${focus},`)) {
          score += 3;
          why.push(focus);
        }
      }
    } else {
      if (t.competitor === "yes") continue;
      const g = nonCompGoal(i.goal);
      if (t.name.includes(`: ${g},`)) {
        score += 4;
        why.push(g);
      }
      const isHome = t.name.endsWith(", home");
      if (/^(Women|Men): /.test(t.name) && isHome === home) {
        score += 2;
        why.push(home ? "home kit" : "full gym");
      }
    }
    out.push({ ...t, score, why, current: !!current && t.name === current });
  }
  return top(out, n);
}

function top(out: Pick[], n: number) {
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const best = out.slice(0, n);
  const cur = out.find((p) => p.current);
  if (cur && !best.includes(cur)) best.push(cur);
  if (best[0]) best[0] = { ...best[0], best: true };
  return best;
}

/** Their daily calories, as assign_trial works them out (Mifflin-St Jeor, activity from days, gentle change for the goal). */
export function targetKcal(i: RepickIntake): number | null {
  if (!i.date_of_birth || !i.height_cm || !i.start_weight_kg || !i.sex) return null;
  const dob = new Date(i.date_of_birth);
  const now = new Date();
  const yrs = now.getFullYear() - dob.getFullYear() - (now < new Date(now.getFullYear(), dob.getMonth(), dob.getDate()) ? 1 : 0);
  const days = i.train_days?.length || i.days_per_week || 3;
  const f = days <= 2 ? 1.375 : days === 3 ? 1.45 : days === 4 ? 1.5 : days === 5 ? 1.55 : 1.65;
  const tdee = (10 * i.start_weight_kg + 6.25 * i.height_cm - 5 * yrs + (i.sex === "male" ? 5 : -161)) * f;
  const g = i.goal;
  const want =
    i.competes && i.comp_phase === "offseason" && ["competition", "muscle", "performance", "health"].includes(g ?? "")
      ? tdee * 1.1
      : g === "fat_loss"
        ? Math.max(tdee * 0.85, tdee - 500)
        : g === "competition"
          ? Math.max(tdee * 0.9, tdee - 500)
          : g === "leaner"
            ? Math.max(tdee * 0.9, tdee - 300)
            : g === "muscle"
              ? tdee * 1.1
              : tdee;
  return Math.min(4000, Math.max(1400, Math.round(want / 200) * 200));
}

export function nutritionStyle(i: RepickIntake) {
  const said = i.dietary_needs ?? "";
  if (i.eats === "vegan" || (!i.eats && /vegan|plant.based/i.test(said))) return "Vegan";
  if (i.eats === "vegetarian" || i.eats === "pescatarian" || (!i.eats && /vegetarian|veggie|no meat|pescatarian/i.test(said))) return "Vegetarian";
  if (i.goal === "muscle" || i.goal === "competition" || i.competes) return "High protein";
  return "Balanced";
}

const kcalOf = (name: string) => Number(/([\d,]+) kcal/.exec(name)?.[1]?.replace(",", "") ?? 0);
const styleOf = (name: string) => name.split(",")[0];

/** Nutrition plans, best first: their style at their calories, then nearby calories, then other styles they can eat. */
export function rankNutrition(list: Tpl[], i: RepickIntake, current: string | null, n = 5): Pick[] {
  const kcal = targetKcal(i);
  const style = nutritionStyle(i);
  const allowed = style === "Vegan" ? ["Vegan"] : style === "Vegetarian" ? ["Vegetarian", "Vegan"] : null;
  const out: Pick[] = [];
  for (const t of list) {
    const k = kcalOf(t.name);
    const s = styleOf(t.name);
    if (allowed && !allowed.includes(s)) continue;
    const why: string[] = [];
    let score = 0;
    if (s === style) {
      score += 5;
      why.push(style);
    }
    if (kcal && k) {
      score -= Math.abs(k - kcal) / 200;
      if (k === kcal) why.push(`${k.toLocaleString("en-GB")} kcal`);
      else why.push(`${k > kcal ? "+" : "-"}${Math.abs(k - kcal)} kcal`);
    }
    out.push({ ...t, score, why, current: !!current && t.name === current });
  }
  return top(out, n);
}
