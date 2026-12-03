import Link from "next/link";
import { Fold } from "@/components/Fold";
import { CoachWeight } from "@/components/home/CoachWeight";
import type { requireProfile, Profile } from "@/lib/auth";
import { dayShort, loadOverview } from "@/lib/coach-overview";
import { WEEKDAY_NAMES } from "@/lib/checkins";
import { unitWord } from "@/lib/home";
import { PORTIONS } from "@/lib/nutrition";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");
const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function when(iso: string, tz: string | null) {
  const o = { timeZone: tz || "Europe/London" };
  try {
    const day = new Date(iso).toLocaleDateString("en-GB", { ...o, weekday: "short", day: "numeric", month: "short" });
    const time = new Date(iso).toLocaleTimeString("en-GB", { ...o, hour: "numeric", minute: "2-digit", hour12: true }).replace(" ", "");
    return `${day}, ${time}`;
  } catch {
    return iso.slice(0, 10);
  }
}

function Box({ on }: { on: boolean }) {
  return (
    <span className={`ov-box${on ? " on" : ""}`} aria-hidden="true">
      {on ? "✓" : ""}
    </span>
  );
}

/** The client's week at a glance, from Adam's side: like their Home, with each section folding away. */
export async function Glance({ supabase, client }: { supabase: Supa; client: Profile }) {
  const o = await loadOverview(supabase, client);
  const h = o.home;
  const base = `/coach/clients/${client.id}`;
  const first = (client.full_name ?? "").split(" ")[0] || "Their";
  const dateLine = new Date(`${o.today}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const diff = o.weight.now != null && o.weight.prev != null ? o.weight.now - o.weight.prev : null;
  const t = o.training;
  const ck = h.checkin;
  const ckBig = ck.state === "replied" ? "Replied" : ck.state === "sent" ? "Sent" : ck.day ? (ck.inDays === 0 ? "Today" : WEEKDAY_NAMES[ck.day - 1].slice(0, 3)) : "Any day";
  const ckSub = ck.state === "replied" ? "you've replied" : ck.state === "sent" ? "waiting for your reply" : ck.day ? (ck.inDays === 0 ? "due today" : ck.inDays === 1 ? "due tomorrow" : `due in ${ck.inDays} days`) : "no set day";
  const target = h.food.target;
  const eaten = h.food.eaten;
  const cardio = o.cardio;
  const habitsDone = o.habits.filter((x) => x.done).length;

  return (
    <>
      <span className="muted small" style={{ marginTop: -6 }}>
        {dateLine}, {first}&apos;s time
      </span>

      <div className="ov-tiles">
        <a href="#ov-weight" className="ov-tile">
          <span className="eyebrow">Weight · 7 day avg</span>
          <b className="num">{o.weight.now != null ? o.weight.now.toFixed(1) : "–"}{o.weight.now != null ? <small>kg</small> : null}</b>
          <span className={`small ${diff == null ? "muted" : diff < -0.05 ? "down" : diff > 0.05 ? "up" : "muted"}`}>
            {diff == null ? (o.weight.now == null ? "no weigh-ins this week" : "first week of weigh-ins") : `${diff > 0 ? "+" : ""}${diff.toFixed(1)} kg on last week`}
          </span>
        </a>
        <Link href={`${base}/training`} className={`ov-tile${t.newLogs ? " hot" : ""}`}>
          <span className="eyebrow">Workouts</span>
          <b className="num">
            {t.done}
            {t.hasDays ? <small>of {t.planned}</small> : null}
          </b>
          <span className="small muted">
            this week{t.newLogs ? ` · ${t.newLogs} new log${t.newLogs === 1 ? "" : "s"}` : ""}
          </span>
        </Link>
        <Link href={`${base}/diary`} className="ov-tile">
          <span className="eyebrow">Food logged</span>
          <b className="num">
            {o.food.daysLogged}
            <small>of {o.food.daysSoFar} days</small>
          </b>
          <span className="small muted">{o.food.avgKcal != null ? `avg ${fmt(o.food.avgKcal)} kcal` : "this week"}</span>
        </Link>
        <Link href={`${base}/checkins`} className={`ov-tile${ck.state === "sent" ? " hot" : ""}`}>
          <span className="eyebrow">Check-in</span>
          <b>{ckBig}</b>
          <span className="small muted">{ckSub}</span>
        </Link>
      </div>

      <div className="ov-grid">
        <Fold id="ov-training" title="Training this week" open sum={t.last ? `last logged ${when(t.last.at, client.time_zone)}` : "nothing logged yet"}>
          {t.rows.length ? (
            <div className="ov-rows">
              {t.rows.map((r, i) => {
                const isToday = r.date === o.today;
                const sub = r.log
                  ? [shortDate(r.date), r.log.mins ? `${r.log.mins} min` : null, `${r.log.sets} set${r.log.sets === 1 ? "" : "s"}`, r.log.videos ? `${r.log.videos} set video${r.log.videos === 1 ? "" : "s"}` : null, r.planned ? null : "extra"]
                      .filter(Boolean)
                      .join(" · ")
                  : isToday
                    ? "Today · not logged yet"
                    : r.date < o.today
                      ? "Not logged"
                      : "Planned";
                const href = r.log ? `${base}/diary?d=${r.date}#log-${r.log.id}` : r.workoutId ? `${base}/training?w=${r.workoutId}` : `${base}/training`;
                return (
                  <Link key={`${r.date}-${r.name}-${i}`} href={href} className="ov-row">
                    <span className={`d${isToday ? " today" : ""}`}>{dayShort(r.date)}</span>
                    <span className={`ov-box${r.log ? " on" : !isToday && r.date < o.today ? " miss" : ""}`} aria-hidden="true">
                      {r.log ? "✓" : ""}
                    </span>
                    <span className="n">
                      <b>{r.name}</b>
                      {r.log?.isNew ? <span className="ov-new">New</span> : null}
                      <span>{sub}</span>
                    </span>
                    <span className="go">{r.log ? "Log ›" : "Plan ›"}</span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              {h.workout.hasProgramme ? "No set days on the programme and nothing logged this week." : "No programme yet."}{" "}
              <Link href={`${base}/training`}>Training ›</Link>
            </p>
          )}
        </Fold>

        <Fold id="ov-food" title="Food today" open sum={target?.kcal ? `${fmt(eaten.kcal)} of ${fmt(target.kcal)} kcal` : `${fmt(eaten.kcal)} kcal`}>
          {h.food.style === "portions" && target ? (
            <div className="ov-meals">
              {PORTIONS.map((p) => {
                const tgt = Number(target[p.key as keyof typeof target] ?? 0);
                return (
                  <span key={p.key}>
                    <Box on={(h.food.portions[p.key] ?? 0) >= tgt && tgt > 0} />
                    {h.food.portions[p.key] ?? 0} of {tgt} {p.key}
                  </span>
                );
              })}
            </div>
          ) : target?.kcal ? (
            <>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                <span>
                  <b className="num" style={{ fontSize: 22 }}>
                    {fmt(eaten.kcal)}
                  </b>{" "}
                  <span className="muted small">
                    of {fmt(target.kcal)} kcal · {target.name}
                  </span>
                </span>
                <span className="small muted">{target.kcal - eaten.kcal >= 0 ? `${fmt(target.kcal - eaten.kcal)} left` : `${fmt(eaten.kcal - target.kcal)} over`}</span>
              </div>
              {h.food.style === "plan" && h.food.meals.length ? (
                <div className="ov-meals">
                  {h.food.meals.map((m) => (
                    <span key={m.name}>
                      <Box on={m.done} />
                      {m.name}
                    </span>
                  ))}
                </div>
              ) : null}
              {(
                [
                  ["Protein", eaten.protein_g, target.protein_g],
                  ["Carbs", eaten.carbs_g, target.carbs_g],
                  ["Fat", eaten.fat_g, target.fat_g],
                ] as const
              )
                .filter(([, , g]) => g)
                .map(([n, e, g]) => (
                  <div key={n} className="mbar">
                    <div className="mbar-top small">
                      <b>{n}</b>
                      <span className="muted num">
                        {Math.round(e)} of {g} g
                      </span>
                    </div>
                    <div className={`mbar-track${e > g! * 1.05 ? " over" : ""}`} style={{ height: 7 }}>
                      <i style={{ width: `${Math.min(100, (e / g!) * 100)}%` }} />
                    </div>
                  </div>
                ))}
            </>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              {h.food.hasPlan ? `${fmt(eaten.kcal)} kcal logged so far today.` : `No nutrition plan yet. ${fmt(eaten.kcal)} kcal logged so far today.`}
            </p>
          )}
          <span className="eyebrow" style={{ marginTop: 4 }}>
            This week · kcal
          </span>
          <div className="ov-days">
            {o.food.week.map((d) => {
              const future = d.date > o.today;
              const f = d.kcal != null && d.target ? Math.min(1, d.kcal / d.target) : d.kcal ? 1 : 0;
              return (
                <div key={d.date} className={d.date === o.today ? "today" : undefined}>
                  <i>{d.kcal != null ? <em style={{ height: `${Math.round(f * 100)}%` }} className={d.target && d.kcal > d.target * 1.05 ? "over" : undefined} /> : null}</i>
                  <span>{future ? " " : d.kcal != null ? fmt(d.kcal) : "–"}</span>
                  {dayShort(d.date).charAt(0)}
                </div>
              );
            })}
          </div>
          <Link href={`${base}/diary`} className="small" style={{ alignSelf: "flex-end" }}>
            What they ate ›
          </Link>
        </Fold>

        <Fold id="ov-cardio" title="Cardio and classes" open sum={cardio.target ? `${cardio.minutes} of ${cardio.target} min` : `${cardio.minutes} min`}>
          {cardio.rows.length ? (
            <div className="ov-rows">
              {cardio.rows.map((r, i) => (
                <div key={i} className={`ov-row${r.date ? "" : " nd"}`}>
                  {r.date ? <span className={`d${r.date === o.today ? " today" : ""}`}>{dayShort(r.date)}</span> : null}
                  <Box on={r.done} />
                  <span className="n">
                    <b>{r.name}</b>
                    <span>{r.sub}</span>
                  </span>
                  <span />
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              No cardio planned or logged this week.
            </p>
          )}
          {cardio.stepsTarget || cardio.stepsToday != null ? (
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="small">
                <b className="num">{cardio.stepsToday != null ? fmt(cardio.stepsToday) : "–"}</b>{" "}
                <span className="muted">steps today{cardio.stepsTarget ? ` of ${fmt(cardio.stepsTarget)}` : ""}</span>
              </span>
              {cardio.stepsAvg != null ? <span className="small muted">avg {fmt(cardio.stepsAvg)} this week</span> : null}
            </div>
          ) : null}
        </Fold>

        <Fold id="ov-habits" title="Habits and streaks" open sum={o.habits.length ? `${habitsDone} of ${o.habits.length} today` : undefined}>
          {o.habits.length ? (
            <div className="ov-rows">
              {o.habits.map(({ habit, value, done }) => (
                <div key={habit.id} className="ov-row nd">
                  <Box on={done} />
                  <span className="n">
                    <b>{habit.text}</b>
                    <span>
                      {habit.kind === "tick" || !habit.target
                        ? done
                          ? "Ticked"
                          : "Not yet"
                        : `${value} of ${habit.target} ${unitWord(habit.unit, habit.target)}${habit.kind === "max" ? " max" : ""}`}
                    </span>
                  </span>
                  <span />
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              No habits set. <Link href={`${base}/habits`}>Habits ›</Link>
            </p>
          )}
          <div className="ov-streaks">
            <div>
              <span className="eyebrow">Weighed in</span>
              <b className="num">{o.streaks.weigh.inRow}</b>
              <span className="small muted">
                {o.streaks.weigh.inRow === 1 ? "day" : "days"} in a row
                {!o.streaks.weigh.inRow && o.streaks.weigh.last ? ` · last ${shortDate(o.streaks.weigh.last)}` : ""}
              </span>
            </div>
            <div>
              <span className="eyebrow">Food logged</span>
              <b className="num">{o.streaks.food.inRow}</b>
              <span className="small muted">
                {o.streaks.food.inRow === 1 ? "day" : "days"} in a row
                {!o.streaks.food.inRow && o.streaks.food.last ? ` · last ${shortDate(o.streaks.food.last)}` : ""}
              </span>
            </div>
          </div>
        </Fold>

        <div id="ov-weight" className="wide">
          <CoachWeight supabase={supabase} clientId={client.id} timeZone={client.time_zone} fold />
        </div>
      </div>
    </>
  );
}
