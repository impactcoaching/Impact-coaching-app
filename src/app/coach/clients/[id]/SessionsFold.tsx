import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Fold } from "@/components/Fold";
import { SaveButton } from "@/components/SaveButton";
import {
  addSessions,
  saveCoaching,
  updateSessions,
} from "@/app/actions/onboard";
import { loadInPerson, loadPtPrices } from "@/lib/in-person-server";
import {
  COACHING_TYPES,
  coachingLabel,
  entryLabel,
  entryPrice,
  nextSession,
  nowIn,
  planLine,
  seesYou,
  sessionWhen,
} from "@/lib/in-person";
import { money } from "@/lib/payments";
import { todayIn } from "@/lib/nutrition";
import { WEEKDAYS } from "@/lib/cardio";
import { stripeKeyReady } from "@/lib/stripe";
import { cardPaymentsOn } from "@/lib/coach-billing-server";

const NOTE: Record<string, string> = {
  saved: "Saved.",
  added: "Added.",
  error: "That didn't save. Try again.",
  prices: "Set your prices first (Sessions page).",
};

/** How a client is coached, their session times and sessions left (0095). */
export async function SessionsFold({
  supabase,
  clientId,
  coachId,
  timeZone,
  note,
}: {
  supabase: SupabaseClient;
  clientId: string;
  coachId?: string | null;
  timeZone: string | null;
  note?: string;
}) {
  const [ip, prices, cardsOn] = await Promise.all([
    loadInPerson(supabase, clientId),
    loadPtPrices(supabase),
    cardPaymentsOn(coachId),
  ]);
  // The owner's business takes cards in the platform's Stripe account; any other coach once their own is connected (0089).
  const cardOk = cardsOn && stripeKeyReady();
  if (!ip.ready) return null; // before 0095
  const today = todayIn(timeZone);
  const sees = seesYou(ip.coaching);
  const nx = sees ? nextSession(ip.plan, today, nowIn(timeZone)) : null;
  const c = ip.count;
  const plan = ip.plan;
  const sum = [
    coachingLabel(ip.coaching),
    nx ? `next ${sessionWhen(nx, today)}` : null,
    c ? (c.left >= 0 ? `${c.left} left` : `${-c.left} to pay for`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Fold
      id="ov-sessions"
      title={sees ? "Sessions" : "Coaching"}
      open={!!note || (!!c && c.left <= 1)}
      tone={c && c.left <= 0 ? "warn" : undefined}
      sum={sum}
    >
      {note && NOTE[note] ? (
        <p
          className="small"
          style={{
            margin: 0,
            color:
              note === "saved" || note === "added"
                ? "var(--pink-hi)"
                : "var(--warn)",
          }}
        >
          {NOTE[note]}
        </p>
      ) : null}
      {sees ? (
        <dl className="facts">
          <dt>Times</dt>
          <dd>
            {planLine(plan)}
            {plan ? (
              <span className="muted">
                {" "}
                · {plan.minutes} min{plan.place ? ` · ${plan.place}` : ""}
              </span>
            ) : null}
          </dd>
          <dt>Next</dt>
          <dd>{nx ? sessionWhen(nx, today) : "–"}</dd>
          <dt>Sessions left</dt>
          <dd>
            {c
              ? c.left >= 0
                ? `${c.left}`
                : `${-c.left} to pay for`
              : "None bought yet"}
            {c ? <span className="muted"> · {c.used} logged</span> : null}
          </dd>
          {ip.last ? (
            <>
              <dt>Last session</dt>
              <dd>
                {ip.last.name}
                <span className="muted">
                  {" "}
                  ·{" "}
                  {new Date(ip.last.at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}

      {sees && ip.entries.length ? (
        <ul
          className="stack small"
          style={{ listStyle: "none", padding: 0, margin: 0, gap: 6 }}
        >
          {[...ip.entries]
            .reverse()
            .slice(0, 8)
            .map((e) => (
              <li
                key={e.id}
                className="row"
                style={{ justifyContent: "space-between", gap: 8 }}
              >
                <span>
                  {entryLabel(e)}
                  {entryPrice(e) ? (
                    <span className="muted no-play"> · {entryPrice(e)}</span>
                  ) : null}
                  <span className="muted">
                    {" "}
                    ·{" "}
                    {new Date(e.created_at).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                  {e.note ? <span className="muted"> · {e.note}</span> : null}
                </span>
                <span className="row" style={{ gap: 6 }}>
                  {e.kind !== "late" ? (
                    <span className={`chip${e.paid_at ? "" : " warn"}`}>
                      {e.paid_at
                        ? "Paid"
                        : e.method === "card"
                          ? "Card, not paid yet"
                          : "Not paid yet"}
                    </span>
                  ) : null}
                  {e.kind !== "late" && e.method === "bank" ? (
                    <form action={updateSessions}>
                      <input type="hidden" name="client" value={clientId} />
                      <input type="hidden" name="entry" value={e.id} />
                      <input
                        type="hidden"
                        name="do"
                        value={e.paid_at ? "unpaid" : "paid"}
                      />
                      <button className="link small">
                        {e.paid_at ? "Undo" : "Mark paid"}
                      </button>
                    </form>
                  ) : null}
                  <form action={updateSessions}>
                    <input type="hidden" name="client" value={clientId} />
                    <input type="hidden" name="entry" value={e.id} />
                    <input type="hidden" name="do" value="delete" />
                    <button
                      className="link small"
                      aria-label={`Remove ${entryLabel(e)}`}
                    >
                      Remove
                    </button>
                  </form>
                </span>
              </li>
            ))}
        </ul>
      ) : null}

      {sees ? (
        <form
          action={addSessions}
          className="row"
          style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}
        >
          <input type="hidden" name="client" value={clientId} />
          <label className="field" style={{ flex: "1 1 180px" }}>
            Add
            <select className="ctl" name="kind" defaultValue="pack">
              <option value="pack" className="no-play">
                {prices
                  ? `${prices.pack_size}-session pack · ${money(prices.pack, prices.currency)}`
                  : "Session pack"}
              </option>
              <option value="single" className="no-play">
                {prices
                  ? `1 session · ${money(prices.single, prices.currency)}`
                  : "1 session"}
              </option>
              <option value="late">Late cancellation (uses 1)</option>
            </select>
          </label>
          <label className="field" style={{ flex: "1 1 140px" }}>
            Paid by
            <select className="ctl" name="method" defaultValue="bank">
              <option value="bank">Bank transfer</option>
              {cardOk ? <option value="card">Card in the app</option> : null}
            </select>
          </label>
          <label className="check" style={{ paddingBottom: 10 }}>
            <input type="checkbox" name="paid" />
            <span>Already paid</span>
          </label>
          <button className="btn">Add</button>
        </form>
      ) : null}

      <details className="small">
        <summary>
          Change how they&apos;re coached{sees ? " or session times" : ""}
        </summary>
        <form action={saveCoaching} className="stack" style={{ marginTop: 10 }}>
          <input type="hidden" name="client" value={clientId} />
          <div className="choices">
            {COACHING_TYPES.map((t) => (
              <label key={t.value} className="choice">
                <input
                  type="radio"
                  name="coaching"
                  value={t.value}
                  defaultChecked={ip.coaching === t.value}
                />
                {t.label}
              </label>
            ))}
          </div>
          <div className="grid2">
            <label className="field">
              Sessions
              <select
                className="ctl"
                name="sess_mode"
                defaultValue={plan?.mode ?? "fixed"}
              >
                <option value="fixed">Same times each week</option>
                <option value="book">Booked as you go</option>
              </select>
            </label>
            <label className="field">
              Time
              <input
                className="ctl"
                type="time"
                name="sess_time"
                defaultValue={plan?.time ?? "07:00"}
              />
            </label>
            <label className="field">
              Length (minutes)
              <input
                className="ctl num"
                type="number"
                name="sess_minutes"
                min={15}
                max={180}
                defaultValue={plan?.minutes ?? prices?.minutes ?? 45}
              />
            </label>
            <label className="field">
              Where
              <input
                className="ctl"
                name="sess_place"
                maxLength={80}
                defaultValue={plan?.place ?? ""}
              />
            </label>
            <label className="field">
              Next booked session
              <input
                className="ctl"
                type="date"
                name="sess_next_on"
                defaultValue={plan?.next_on ?? ""}
              />
              <span className="hint small">For booked as you go.</span>
            </label>
            <label className="field">
              Late cancellation counts under
              <select
                className="ctl"
                name="sess_late"
                defaultValue={String(plan?.late_hours ?? 24)}
              >
                {[0, 12, 24, 48].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "No rule" : `${n} hours`}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Check-ins every
              <select
                className="ctl"
                name="checkin_weeks"
                defaultValue={String(ip.checkinWeeks)}
              >
                <option value="1">Week</option>
                <option value="2">Two weeks</option>
              </select>
            </label>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend
              className="small"
              style={{ fontWeight: 600, marginBottom: 6 }}
            >
              Days (same times each week)
            </legend>
            <div className="choices tight">
              {WEEKDAYS.map((d, i) => (
                <label key={d} className="choice">
                  <input
                    type="checkbox"
                    name="sess_days"
                    value={i + 1}
                    defaultChecked={plan?.days.includes(i + 1)}
                  />
                  {d}
                </label>
              ))}
            </div>
          </fieldset>
          <SaveButton label="Save" />
        </form>
      </details>
      {sees && !prices ? (
        <p className="fine">
          <Link href="/coach/sessions#prices">Set your session prices</Link> to
          add packs here.
        </p>
      ) : null}
    </Fold>
  );
}
