"use client";

import { saveTemplateNutrition } from "@/app/actions/templates";
import { PlanBuilder } from "@/app/coach/clients/[id]/nutrition/PlanBuilder";
import type { DayType, Food, Style } from "@/lib/nutrition";
import type { Candidate } from "@/lib/meal-options";

/** A nutrition template, in the same builder as a client's plan. */
export function TemplatePlan({ templateId, style, notes, days, foods, candidates }: { templateId: string; style: Style; notes: string | null; days: DayType[]; foods: Food[]; candidates: Candidate[] }) {
  return (
    <PlanBuilder
      initialStyle={style}
      initialNotes={notes}
      initialDays={days}
      foods={foods}
      candidates={candidates}
      clientFirst="the client"
      country={null}
      kj={false}
      onSave={(plan) => saveTemplateNutrition({ templateId, ...plan })}
    />
  );
}
