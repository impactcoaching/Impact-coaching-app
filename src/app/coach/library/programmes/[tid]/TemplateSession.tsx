"use client";

import { saveTemplateSession, setTemplateBlock, setTemplateSessionDays } from "@/app/actions/templates";
import type { Exercise, PlanExercise } from "@/lib/training";
import { Builder } from "@/app/coach/clients/[id]/training/Builder";
import type { BuilderBoxes } from "@/lib/features";
import { BlockEdit } from "@/app/coach/clients/[id]/training/WarmControls";
import type { BlockSetting, Move } from "@/lib/warmups";
import { WorkoutDays } from "@/app/coach/clients/[id]/training/WorkoutDays";

/** One session of a programme template: its days, its warm-up and cool-down, and its exercises, in the same builder as a client's. */
export function TemplateSession({
  templateId,
  index,
  name,
  weekdays,
  exercises,
  library,
  boxes,
  warmup,
  cooldown,
  autoWarm,
  autoCool,
  mobilityNames,
}: {
  warmup: BlockSetting;
  cooldown: BlockSetting;
  autoWarm: Move[];
  autoCool: Move[];
  mobilityNames: string[];
  boxes?: BuilderBoxes;
  templateId: string;
  index: number;
  name: string;
  weekdays: number[];
  exercises: PlanExercise[];
  library: Exercise[];
}) {
  return (
    <>
      <div className="card">
        <WorkoutDays initial={weekdays} first="the client" onSave={(days) => setTemplateSessionDays(templateId, index, days)} />
        <div className="stack" style={{ gap: 10, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <BlockEdit onSave={(b) => setTemplateBlock(templateId, index, "warmup", b)} which="warmup" initial={warmup} auto={autoWarm} extraNames={mobilityNames} />
          <BlockEdit onSave={(b) => setTemplateBlock(templateId, index, "cooldown", b)} which="cooldown" initial={cooldown} auto={autoCool} extraNames={mobilityNames} />
        </div>
      </div>
      <Builder
        workoutName={name}
        initial={exercises}
        library={library}
        gymName={null}
        gymKit={null}
        clientFirst="the client"
        boxes={boxes}
        onSave={(n, list) => saveTemplateSession({ templateId, index, name: n, exercises: list })}
      />
    </>
  );
}
