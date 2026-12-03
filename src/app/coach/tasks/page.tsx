import { requireCoach } from "@/lib/auth";
import { addTask } from "@/app/actions/tasks";
import { coachToday, loadDoneTasks, loadOpenTasks } from "@/lib/tasks";
import { BUCKETS, bucketOf } from "@/lib/tasks-shared";
import { TaskForm } from "@/components/tasks/TaskForm";
import { TaskList } from "@/components/tasks/TaskList";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireCoach();
  const today = await coachToday(profile.time_zone);
  const [{ tasks, ready }, done, { data: people }] = await Promise.all([
    loadOpenTasks(supabase),
    loadDoneTasks(supabase, today),
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").not("status", "in", "(signing_up,ended)").order("full_name"),
  ]);
  const clients = (people ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string | null) || "No name yet" }));
  const back = "/coach/tasks";
  return (
    <>
      <span className="eyebrow">Tasks</span>
      <h1>
        To do
        <span>{tasks.length ? `${tasks.length} open` : "all clear"}</span>
      </h1>
      {!ready ? (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>Run SQL 0064_coach_tasks.sql to switch tasks on.</p>
        </div>
      ) : null}
      {sp.task === "check" ? <p className="small" style={{ color: "var(--warn)", margin: 0 }}>Give the task a name, then try again.</p> : null}
      {sp.task === "error" ? <p className="small" style={{ color: "var(--warn)", margin: 0 }}>That didn&apos;t save. Try again.</p> : null}
      <div className="card">
        <TaskForm action={addTask} back={back} today={today} clients={clients} />
      </div>
      {BUCKETS.map((b) => {
        const list = tasks.filter((t) => bucketOf(t, today) === b.key);
        if (!list.length) return null;
        return (
          <div key={b.key} className={`card task-group${b.key === "overdue" ? " late" : ""}`}>
            <h2>
              {b.label} <span className="muted small">{list.length}</span>
            </h2>
            <TaskList tasks={list} today={today} back={back} clients={clients} />
          </div>
        );
      })}
      {done.length ? (
        <details className="card fold">
          <summary>
            <h2>Done</h2>
            <span className="sum">last 2 weeks · {done.length}</span>
          </summary>
          <div className="fold-body">
            <TaskList tasks={done} today={today} back={back} />
          </div>
        </details>
      ) : null}
    </>
  );
}
