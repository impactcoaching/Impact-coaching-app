import Link from "next/link";
import { WEEKDAY_NAMES } from "@/lib/checkins";
import { PORTIONS, toKj } from "@/lib/nutrition";
import { getBrand } from "@/lib/brand-server";

const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");

/** Weeks (or days, near the end) to a show or goal date. */
export function CountdownCard({ days, title, sub }: { days: number; title: string; sub: string }) {
  const weeks = Math.floor(days / 7);
  const [n, unit] = days >= 14 ? [weeks, "weeks"] : [days, days === 1 ? "day" : "days"];
  return (
    <section className="card home-goal">
      <div style={{ minWidth: 0 }}>
        <span className="eyebrow">{sub}</span>
        <h2 style={{ marginTop: 6 }}>{title}</h2>
      </div>
      <span className="home-big home-goal-n">
        {n}
        <small>{unit}</small>
      </span>
    </section>
  );
}

function Ring({ frac }: { frac: number }) {
  const r = 48, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return (
    <svg viewBox="0 0 112 112" aria-hidden="true">
      <defs>
        <linearGradient id="home-ring" x1="0" x2="1">
          <stop offset="0" style={{ stopColor: "var(--pink)" }} />
          <stop offset="1" style={{ stopColor: "var(--pink-hi)" }} />
        </linearGradient>
      </defs>
      <circle cx="56" cy="56" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
      <circle cx="56" cy="56" r={r} fill="none" stroke="url(#home-ring)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * f).toFixed(1)} ${c.toFixed(1)}`} />
    </svg>
  );
}

type Target = { kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; palms: number | null; fists: number | null; cupped: number | null; thumbs: number | null };
type Eaten = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

/** Food today: calories left and macros left; meals ticked for meal plans; hand portions left for portions plans. */
export async function FoodCard({
  style,
  target,
  eaten,
  kj,
  meals,
  portions,
  waiting,
}: {
  style: "macros" | "plan" | "portions" | null;
  target: Target | null;
  eaten: Eaten;
  kj: boolean;
  meals: { name: string; done: boolean }[];
  portions: Record<string, number>;
  waiting: boolean;
}) {
  const { COACH_NAME } = await getBrand();
  const title = style === "portions" ? "Hand portions left today" : style === "plan" ? "Your meal plan today" : "Food today";
  let body: React.ReactNode;
  if (style === "portions" && target) {
    body = (
      <div className="home-hands">
        {PORTIONS.map((p) => {
          const t = Number(target[p.key as keyof Target] ?? 0);
          const left = Math.max(0, t - (portions[p.key] ?? 0));
          return (
            <div key={p.key}>
              <b className="home-big num">{left}</b>
              <span>
                {p.key} left
                <br />
                {p.what}
              </span>
            </div>
          );
        })}
      </div>
    );
  } else if (target?.kcal) {
    const left = target.kcal - eaten.kcal;
    const bars = (
      [
        ["Protein", eaten.protein_g, target.protein_g],
        ["Carbs", eaten.carbs_g, target.carbs_g],
        ["Fat", eaten.fat_g, target.fat_g],
      ] as const
    ).filter(([, , t]) => t);
    body = (
      <div className="home-food">
        <div className="home-ring">
          <Ring frac={eaten.kcal / target.kcal} />
          <div className="c">
            <b className="home-big">{fmt(Math.abs(left))}</b>
            <span>{left >= 0 ? "kcal left" : "kcal over"}</span>
            {kj ? <span>{fmt(toKj(Math.abs(left)))} kJ</span> : null}
          </div>
        </div>
        {style === "plan" && meals.length ? (
          <div className="home-meals">
            {meals.map((m) => (
              <div key={m.name} className="home-meal">
                <span className={`home-box${m.done ? " on" : ""}`} aria-hidden="true">
                  {m.done ? "✓" : ""}
                </span>
                <span>
                  {m.name}
                  <span className="sr-only">{m.done ? " (logged)" : ""}</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="home-bars">
            {bars.map(([n, e, t]) => (
              <div key={n} className="mbar">
                <div className="mbar-top small">
                  <b>{n}</b>
                  <span className="muted num">{Math.max(0, Math.round(t! - e))} g left</span>
                </div>
                <div className={`mbar-track${e > t! * 1.05 ? " over" : ""}`} style={{ height: 7 }}>
                  <i style={{ width: `${Math.min(100, (e / t!) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  } else {
    body = (
      <p className="muted small" style={{ margin: 0 }}>
        {waiting ? `Log what you normally eat, so ${COACH_NAME} can see where your calories are now. ${fmt(eaten.kcal)} kcal so far today.` : `${fmt(eaten.kcal)} kcal logged so far today.`}
      </p>
    );
  }
  return (
    <section className="card" data-tour="home-food">
      <div className="home-head">
        <span className="eyebrow">{title}</span>
        <Link href="/app/food" className="small" style={{ fontWeight: 600, textDecoration: "none" }}>
          Diary ›
        </Link>
      </div>
      {body}
      <Link href="/app/food" className="btn block">
        Log food
      </Link>
    </section>
  );
}

/** Today's workout from the days Adam set, or a rest day. */
export async function WorkoutCard({ workout, done, restDay, sport }: { workout: { id: string; name: string; count: number } | null; done: boolean; restDay: boolean; sport?: "Match" | "Club training" | null }) {
  const { COACH_NAME } = await getBrand();
  if (!workout && sport) {
    return (
      <section className="card">
        <span className="eyebrow">Today</span>
        <div>
          <h2 className="home-wkname">{sport === "Match" ? "Match day" : "Club training"}</h2>
          <span className="small muted">No gym session today.</span>
        </div>
      </section>
    );
  }
  if (!workout) {
    return (
      <section className="card">
        <span className="eyebrow">{restDay ? "Today · rest day" : "Today's workout"}</span>
        <div>
          <h2 className="home-wkname">{restDay ? "Rest and recover" : "No workout set yet"}</h2>
          <span className="small muted">{restDay ? "A walk still counts towards your steps." : `Your sessions will show here once ${COACH_NAME} sets them.`}</span>
        </div>
      </section>
    );
  }
  return (
    <section className="card">
      <span className="eyebrow">{done ? "Today's workout · done" : "Today's workout"}</span>
      <div className="home-head" style={{ alignItems: "center" }}>
        <div style={{ minWidth: 0 }}>
          <h2 className="home-wkname">{workout.name}</h2>
          <span className="small muted">
            {done ? `Nice work. Saved for ${COACH_NAME}.` : `${workout.count} exercise${workout.count === 1 ? "" : "s"}`}
          </span>
        </div>
        {!done ? (
          <Link href={`/app/train/${workout.id}`} className="btn primary small">
            Start
          </Link>
        ) : null}
      </div>
    </section>
  );
}

/** When the check-in is due, that it's sent, or that Adam has replied. */
export async function CheckinTile({ state, day, inDays, pausedUntil }: { state: "replied" | "sent" | "due"; day: number | null; inDays: number | null; pausedUntil?: string | null }) {
  const { COACH_NAME } = await getBrand();
  if (pausedUntil && state === "due") {
    const back = new Date(`${pausedUntil}T12:00:00Z`);
    back.setUTCDate(back.getUTCDate() + 1);
    return (
      <Link href="/app/checkin" className="card home-tile">
        <span className="eyebrow">Check-in</span>
        <span className="home-big" style={{ fontSize: 30 }}>
          Paused
        </span>
        <span className="small muted">Back on {back.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</span>
        <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
          Send one anyway ›
        </span>
      </Link>
    );
  }
  const big = state === "replied" ? "Replied" : state === "sent" ? "Sent" : day ? (inDays === 0 ? "Today" : WEEKDAY_NAMES[day - 1].slice(0, 3)) : "Any day";
  const sub =
    state === "replied" ? `${COACH_NAME} has replied` : state === "sent" ? `${COACH_NAME} will reply soon` : day ? (inDays === 0 ? "Due today" : `Due in ${inDays} day${inDays === 1 ? "" : "s"}`) : "Check in when it suits";
  return (
    <Link href="/app/checkin" className={`card home-tile${state !== "sent" && (state === "replied" || inDays === 0) ? " home-hot" : ""}`}>
      <span className="eyebrow">Check-in</span>
      <span className="home-big" style={{ fontSize: 30 }}>
        {big}
      </span>
      <span className="small muted">{sub}</span>
      <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
        {state === "replied" ? "Watch ›" : state === "sent" ? "See it ›" : "Start ›"}
      </span>
    </Link>
  );
}

/** A dot for each day this week: trained, logged food, weighed in. */
export function WeekCard({ days, todayIndex }: { days: [boolean, boolean, boolean][]; todayIndex: number }) {
  const names = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <section className="card">
      <span className="eyebrow">This week</span>
      <div className="home-week">
        {days.map((d, i) => (
          <div key={i} className={`d${i === todayIndex ? " today" : ""}`}>
            {names[i]}
            <div className="dots">
              {d.map((on, j) => (
                <i key={j} className={on ? "on" : ""} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="home-legend">
        <span>Top: trained</span>
        <span>Middle: food logged</span>
        <span>Bottom: weighed in</span>
      </div>
    </section>
  );
}
