import { requireCoach } from "@/lib/auth";
import { loadCoachInbox } from "@/lib/messages-server";
import { DEFAULT_NUDGE } from "@/lib/scheduled";
import { WEEKDAY_NAMES } from "@/lib/checkins";
import { saveNudge } from "@/app/actions/scheduled";
import { MessagesTabs, ScheduledTabs } from "@/components/MessagesTabs";
import { SaveButton } from "@/components/SaveButton";

/** The check-in nudge: on a client's check-in day, a message if they haven't checked in yet. */
export default async function CoachNudge({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { supabase, user } = await requireCoach();
  const sp = await searchParams;
  const [{ clientTotal, groupTotal, total }, nudge, { data: people }, { data: settings }] = await Promise.all([
    loadCoachInbox(supabase, user.id),
    supabase.from("checkin_nudges").select("enabled, send_time, body, email, skip_days").maybeSingle(),
    supabase.from("profiles").select("id, full_name").eq("role", "client").in("status", ["active", "trial"]).order("full_name"),
    supabase.from("client_settings").select("client_id, checkin_day, checkin_nudge"),
  ]);
  const n = nudge.data;
  const set = new Map((settings ?? []).map((s) => [s.client_id as string, s]));
  const getting = (people ?? []).filter((p) => set.get(p.id)?.checkin_day && set.get(p.id)?.checkin_nudge !== false);
  const noDay = (people ?? []).filter((p) => !set.get(p.id)?.checkin_day);
  return (
    <>
      <span className="eyebrow">Messages</span>
      <h1>
        Messages<span>{total || "no"} unread</span>
      </h1>
      <MessagesTabs active="scheduled" clients={clientTotal} groups={groupTotal} />
      <ScheduledTabs active="nudge" />
      {nudge.error ? <p className="alert small" style={{ margin: 0 }}>Run 0087_scheduled_messages.sql in Supabase to turn on the check-in nudge.</p> : null}
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>That didn&apos;t save. Check the time and message.</p> : null}

      <form action={saveNudge} className="card stack" style={{ gap: 12 }}>
        <label className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input type="checkbox" name="enabled" defaultChecked={n?.enabled ?? false} style={{ width: 20, height: 20, accentColor: "var(--pink)" }} />
          <b>Send a check-in nudge</b>
        </label>
        <p className="small muted" style={{ margin: 0 }}>On a client&apos;s check-in day, if they haven&apos;t checked in yet, they get this at</p>
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input className="ctl" type="time" name="send_time" required defaultValue={(n?.send_time ?? "17:00").slice(0, 5)} aria-label="Time" style={{ width: 130 }} />
          <span className="small muted">their time</span>
        </div>
        <label className="field">
          Message
          <textarea className="ctl" name="body" rows={3} maxLength={4000} required defaultValue={n?.body ?? DEFAULT_NUDGE} />
        </label>
        <label className="field">
          Skip anyone who checked in within
          <select className="ctl" name="skip_days" defaultValue={String(n?.skip_days ?? 4)}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <option key={d} value={d}>
                {d} day{d === 1 ? "" : "s"}
              </option>
            ))}
          </select>
        </label>
        <label className="row small" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input type="checkbox" name="email" defaultChecked={n?.email ?? false} style={{ width: 18, height: 18, accentColor: "var(--pink)" }} />
          Email it to them too
        </label>
        <SaveButton label="Save" />
      </form>

      <div className="card stack" style={{ gap: 6 }}>
        <b className="small muted">Who gets it · {getting.length}</b>
        {getting.map((p) => (
          <div key={p.id} className="row small" style={{ justifyContent: "space-between" }}>
            <span>{p.full_name || "Client"}</span>
            <span className="muted">{WEEKDAY_NAMES[(set.get(p.id)!.checkin_day as number) - 1]}s</span>
          </div>
        ))}
        {noDay.length ? (
          <p className="small muted" style={{ margin: "6px 0 0" }}>
            No check-in day set, so no nudge: {noDay.map((p) => (p.full_name || "Client").split(" ")[0]).join(", ")}. Set a day on their Check-ins page.
          </p>
        ) : null}
        <p className="small muted" style={{ margin: 0 }}>Turn it off for one client on their Check-ins page.</p>
      </div>
    </>
  );
}
