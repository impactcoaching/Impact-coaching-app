import { getBrand } from "@/lib/brand-server";
import { paySessions } from "@/app/actions/onboard";
import { entryLabel, entryPrice, nextSession, nowIn, sessionWhen } from "@/lib/in-person";
import type { InPerson } from "@/lib/in-person-server";

/** Home for clients who train with their coach in person (0095): next session, sessions left, last session. */
export async function SessionsCard({ ip, today, tz, readOnly, note }: { ip: InPerson; today: string; tz: string | null; readOnly: boolean; note?: string }) {
  const { COACH_NAME, IS_IMPACT } = await getBrand();
  const nx = nextSession(ip.plan, today, nowIn(tz));
  const c = ip.count;
  const unpaid = c?.unpaid ?? [];
  const late = ip.plan?.late_hours ?? 0;
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <span className="eyebrow">Next session with {COACH_NAME}</span>
      <span className="home-big" style={{ fontSize: 30, textTransform: "uppercase" }}>
        {nx ? sessionWhen(nx, today) : ip.plan?.mode === "book" ? "To be booked" : "No times set yet"}
      </span>
      {ip.plan ? (
        <span className="small muted">
          {ip.plan.minutes} min{ip.plan.place ? ` · ${ip.plan.place}` : ""}
          {late ? ` · can't make it? Let ${COACH_NAME} know ${late} hours before` : ""}
        </span>
      ) : null}
      {c ? (
        <div className="row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--line)", paddingTop: 8 }}>
          <span className="small">{c.left >= 0 ? "Sessions left" : "Sessions to pay for"}</span>
          <b className="home-big" style={{ fontSize: 24, color: c.left <= 1 ? "var(--pink-hi)" : undefined }}>
            {c.left >= 0 ? (c.packSize ? `${c.left} of ${Math.max(c.packSize, c.left)}` : c.left) : -c.left}
          </b>
        </div>
      ) : null}
      {ip.last ? (
        <span className="small muted">
          Last session: {ip.last.name}, {new Date(ip.last.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
          {ip.last.sets ? ` · ${ip.last.sets} sets` : ""}
        </span>
      ) : null}
      {note === "paid" ? <p className="alert ok small" style={{ margin: 0 }}>Thanks, that&apos;s paid.</p> : null}
      {note === "error" || note === "setup" ? <p className="alert small" style={{ margin: 0 }}>Card payments aren&apos;t working right now. Please let {COACH_NAME} know.</p> : null}
      {unpaid.map((e) =>
        e.method === "card" && IS_IMPACT ? (
          <form key={e.id} action={paySessions} className="no-play">
            <input type="hidden" name="entry" value={e.id} />
            <button className="btn primary" style={{ width: "100%" }} disabled={readOnly}>
              Pay for {entryLabel(e).toLowerCase()} · {entryPrice(e)}
            </button>
          </form>
        ) : (
          <p key={e.id} className="small no-play" style={{ margin: 0 }}>
            To pay: {entryLabel(e).toLowerCase()}, {entryPrice(e)} by bank transfer. {COACH_NAME} will tick it off when it arrives.
          </p>
        ),
      )}
    </div>
  );
}
