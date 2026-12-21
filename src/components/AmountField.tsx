"use client";

import { unitGrams, unitWord, type Food } from "@/lib/nutrition";
import { NumField } from "./NumField";

/**
 * The amount box on a plan, own day or recipe line. Counted foods (eggs, slices of bread, bananas…)
 * are typed as a number of them (show gramsNote() under the food's name); everything else in grams.
 * The plan always stores grams.
 */
export function AmountField({
  food,
  grams,
  onGrams,
  min = 0,
  fallback = 0,
  style,
}: {
  food: Pick<Food, "unit_name" | "serving_g"> | null | undefined;
  grams: number;
  onGrams: (g: number) => void;
  min?: number;
  fallback?: number;
  style?: React.CSSProperties;
}) {
  const per = unitGrams(food);
  if (per && food?.unit_name) {
    const n = Math.round((grams / per) * 100) / 100;
    return (
      <>
        <NumField
          className="ctl num"
          style={style}
          decimal
          min={0}
          fallback={n || 1}
          aria-label={`Number of ${unitWord(food.unit_name, 2)}`}
          value={n}
          onValue={(c) => onGrams(c == null ? 0 : Math.round(c * per * 10) / 10)}
        />
        <span className="muted small" style={{ whiteSpace: "nowrap" }}>
          {unitWord(food.unit_name, n > 1 ? 2 : 1)}
        </span>
      </>
    );
  }
  return (
    <>
      <NumField className="ctl num" style={style} decimal min={min} fallback={fallback} aria-label="Grams" value={grams} onValue={(g) => onGrams(g ?? 0)} />
      <span className="muted small">g</span>
    </>
  );
}
