import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { loadCoachGroups } from "@/lib/groups-server";
import { loadOneScheduled, loadScheduleClients } from "@/lib/scheduled-server";
import { updateScheduled } from "@/app/actions/scheduled";
import { ScheduleForm } from "@/components/scheduled/ScheduleForm";
import { SCHEDULE_ERRORS as ERRORS } from "@/lib/scheduled";

/** Change a scheduled message before it goes. */
export default async function EditScheduled({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const { supabase, user } = await requireCoach();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [s, clients, groups] = await Promise.all([loadOneScheduled(supabase, id), loadScheduleClients(supabase), loadCoachGroups(supabase, user.id)]);
  if (!s) notFound();
  return (
    <>
      <Link href="/coach/messages/scheduled" className="small">
        ‹ Scheduled
      </Link>
      <h1>Edit message</h1>
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.err] ?? ERRORS.save}</p> : null}
      {s.status !== "scheduled" ? (
        <p className="alert small" style={{ margin: 0 }}>This one has {s.status === "sent" ? "already gone" : "been cancelled"}.</p>
      ) : (
        <div className="card">
          <ScheduleForm
            action={updateScheduled}
            clients={clients}
            groups={groups.map((g) => ({ id: g.id, name: g.name, members: g.members }))}
            label="Save"
            initial={{
              id: s.id,
              to: s.group_id ? "group" : "clients",
              client_ids: s.client_ids,
              group_id: s.group_id,
              body: s.body,
              send_on: s.send_on,
              send_time: s.send_time,
              mine: !!s.zone,
              email: s.email,
            }}
          />
          <p className="small muted" style={{ margin: "10px 0 0" }}>Anyone who already has it won&apos;t get it again.</p>
        </div>
      )}
    </>
  );
}
