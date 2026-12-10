import Link from "next/link";
import { minutesFor } from "@/lib/forms";
import type { openFormsFor } from "@/lib/forms-server";

/** Home: forms from the coach waiting to be filled in (0088). */
export function FormCards({ forms, coachName }: { forms: Awaited<ReturnType<typeof openFormsFor>>; coachName: string }) {
  return (
    <>
      {forms.map((fm) => (
        <Link key={fm.id} href={`/app/forms/${fm.id}`} className="card formcard">
          <span className="eyebrow">New from {coachName}</span>
          <h2>{fm.title}</h2>
          <span className="muted small">
            {fm.questions.length} question{fm.questions.length === 1 ? "" : "s"} · about {minutesFor(fm.questions)} min
            {fm.due_on ? ` · due ${new Date(`${fm.due_on}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}` : ""}
          </span>
          {fm.message ? <span className="small" style={{ whiteSpace: "pre-wrap" }}>{fm.message}</span> : null}
          <span className="small">{Object.keys(fm.answers ?? {}).length ? "Carry on where you left off →" : "Fill it in →"}</span>
        </Link>
      ))}
    </>
  );
}
