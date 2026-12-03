import Link from "next/link";
import { deleteTask, toggleTask, updateTask } from "@/app/actions/tasks";
import { bucketOf, dueLabel, REPEATS, type Task } from "@/lib/tasks-shared";
import { TaskForm } from "./TaskForm";

/** One task: tick box, title, who and when, and Edit folded away. */
export function TaskRow({ t, today, back, clients, showClient = true }: { t: Task; today: string; back: string; clients?: { id: string; name: string }[]; showClient?: boolean }) {
  const b = t.done_at ? null : bucketOf(t, today);
  return (
    <div className={`task${t.done_at ? " done" : ""}`}>
      <form action={toggleTask}>
        <input type="hidden" name="id" value={t.id} />
        <input type="hidden" name="back" value={back} />
        <button className={`task-tick${t.done_at ? " on" : ""}`} aria-label={t.done_at ? `Untick ${t.title}` : `Tick off ${t.title}`}>
          {t.done_at ? "✓" : ""}
        </button>
      </form>
      <div className="task-body">
        <span className="task-title">{t.title}</span>
        <span className="task-meta">
          {showClient && t.client_id ? (
            <Link href={`/coach/clients/${t.client_id}`} className="task-who">
              {t.client_name || "Client"}
            </Link>
          ) : null}
          {t.due_on && !t.done_at ? <span className={b === "overdue" ? "late" : b === "today" ? "now" : undefined}>{dueLabel(t.due_on, today)}</span> : null}
          {t.repeat !== "none" ? <span title={REPEATS.find((r) => r.value === t.repeat)?.label}>↻ {REPEATS.find((r) => r.value === t.repeat)?.label.toLowerCase()}</span> : null}
        </span>
        {t.note ? <span className="task-note-text">{t.note}</span> : null}
      </div>
      {!t.done_at ? (
        <details className="task-edit">
          <summary className="small">Edit</summary>
          <div className="task-edit-body">
            <TaskForm action={updateTask} onDelete={deleteTask} back={back} today={today} clients={clients} clientId={clients ? undefined : (t.client_id ?? undefined)} task={t} label="Save" />
          </div>
        </details>
      ) : null}
    </div>
  );
}

export function TaskList({ tasks, today, back, clients, showClient, empty }: { tasks: Task[]; today: string; back: string; clients?: { id: string; name: string }[]; showClient?: boolean; empty?: string }) {
  if (!tasks.length) return empty ? <p className="small muted" style={{ margin: 0 }}>{empty}</p> : null;
  return (
    <div className="tasks">
      {tasks.map((t) => (
        <TaskRow key={t.id} t={t} today={today} back={back} clients={clients} showClient={showClient} />
      ))}
    </div>
  );
}
