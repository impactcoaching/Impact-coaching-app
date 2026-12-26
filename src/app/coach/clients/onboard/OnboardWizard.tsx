"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { onboardClient, type OnboardResult } from "@/app/actions/onboard";
import { InviteLink } from "@/components/InviteLink";
import { InviteQr } from "@/components/InviteQr";
import { DayPicker } from "@/components/TrainDays";
import { useBrand } from "@/components/BrandProvider";
import { CONSULT } from "@/lib/consult";
import { APP_TICKS, COACHING_TYPES, DEFAULT_TICKS, packSaving, type CoachingType, type PtPrices } from "@/lib/in-person";
import { CURRENCIES, money } from "@/lib/payments";
import { WEEKDAYS } from "@/lib/cardio";
import { ALLERGIES, COMP_PHASES, COUNTRIES, DIVISIONS, EATS, EXPERIENCE, FEDERATIONS, GOALS, GYM_PRESETS, NUTRITION_STYLES, SCREENING } from "@/lib/options";
import { withCoach } from "@/lib/brand";

type Step = "client" | "consult" | "goal" | "training" | "food" | "health" | "sessions" | "checkins" | "payment" | "app";
const NAMES: Record<Step, string> = {
  client: "Client",
  consult: "Consult",
  goal: "Goal",
  training: "Training",
  food: "Food",
  health: "Health",
  sessions: "Sessions",
  checkins: "Check-ins",
  payment: "Payment",
  app: "App",
};

function stepsFor(type: CoachingType, send: boolean): Step[] {
  if (type === "in_person") return ["client", "consult", "goal", "health", "sessions", "payment", "app"];
  if (type === "online") return send ? ["client", "consult", "checkins", "payment"] : ["client", "consult", "goal", "training", "food", "health", "checkins", "payment"];
  return ["client", "consult", "goal", "training", "food", "health", "sessions", "checkins", "payment"];
}

const fs = { border: 0, padding: 0, margin: 0 } as const;
/** A price box: digits with up to 2 decimals, a currency sign or code allowed in front. */
const MONEY = "\\s*[A-Za-z]{0,3}\\s*[$£€]?\\s*[0-9][0-9,]*(\\.[0-9]{1,2})?\\s*";
const legend = { fontWeight: 600, marginBottom: 8 } as const;

export function OnboardWizard(props: { prices: PtPrices | null; currency: string; cardOk: boolean; packages: { id: string; line: string }[]; tz: string | null }) {
  const [round, setRound] = useState(0);
  return <Inner key={round} {...props} again={() => setRound((r) => r + 1)} />;
}

function Inner({ prices, currency, cardOk, packages, again }: Parameters<typeof OnboardWizard>[0] & { again: () => void }) {
  const { COACH_NAME } = useBrand();
  const [state, action, pending] = useActionState<OnboardResult, FormData>(onboardClient, {});
  const [type, setType] = useState<CoachingType>("in_person");
  const [send, setSend] = useState(false);
  const [step, setStep] = useState(0);
  const [cs, setCs] = useState(0);
  const [goal, setGoal] = useState("");
  const [competes, setCompetes] = useState("no");
  const [trainDays, setTrainDays] = useState<number[]>([]);
  const [sessMode, setSessMode] = useState<"fixed" | "book">("fixed");
  const [sessDays, setSessDays] = useState<number[]>([]);
  const [ptChoice, setPtChoice] = useState<"pack" | "single" | "none">("pack");
  const [ptMethod, setPtMethod] = useState<"card" | "bank">(cardOk ? "card" : "bank");
  const [payMethod, setPayMethod] = useState<"card" | "bank" | "none">("none");
  const [app, setApp] = useState<"app" | "none">("app");
  const [ticks, setTicks] = useState<string[]>(DEFAULT_TICKS);
  const [cur, setCur] = useState(prices?.currency ?? currency);
  const formRef = useRef<HTMLFormElement>(null);

  const steps = useMemo(() => stepsFor(type, send), [type, send]);
  const needPrices = type !== "online" && ptChoice !== "none";
  const at = Math.min(step, steps.length - 1);
  const now = steps[at];
  const is = (s: Step) => now === s;
  const has = (s: Step) => steps.includes(s);
  const last = at === steps.length - 1;

  // A server error names the step to fix: go back to it.
  useEffect(() => {
    if (state.error && state.step && !state.id) {
      const i = steps.indexOf(state.step as Step);
      if (i >= 0) setStep(i);
    }
    // Only when a new answer comes back, not when the steps change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    moved.current = true;
  }, [at]);

  // Submit by hand so React doesn't clear every typed answer when the server sends back an error.
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  }

  function next() {
    // Check what's on this step before moving on (fields on hidden steps aren't checked by the browser).
    const section = formRef.current?.querySelector<HTMLElement>(`[data-step="${now}"]`);
    const bad = section ? Array.from(section.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")).find((el) => !el.checkValidity()) : null;
    if (bad) {
      bad.reportValidity();
      return;
    }
    setStep(at + 1);
  }

  if (state.id) {
    const first = (state.name ?? "").split(" ")[0] || "them";
    const inGym = type !== "online";
    return (
      <div className="card stack" style={{ maxWidth: 720 }}>
        <h2>{state.name} is added</h2>
        {state.error ? (
          <p className="alert error" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.noApp ? (
          <p className="muted" style={{ margin: 0 }}>
            No app invite. {first}&apos;s profile, sessions and progress live on your side. You can send a link later from their profile.
          </p>
        ) : state.link ? (
          <>
            <p className="muted" style={{ margin: 0 }}>
              {inGym
                ? `Get ${first} into the app before they leave: they scan this with their phone camera and pick a password.`
                : send
                  ? `Send ${first} this link. They pick a password, then answer the questionnaire.`
                  : `Send ${first} this link. They pick a password and they're in. Their answers are already filled in.`}
            </p>
            {inGym ? <InviteQr link={state.link} /> : null}
            <InviteLink link={state.link} name={state.name ?? ""} filled={!send || inGym} />
          </>
        ) : null}
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn" href={`/coach/clients/${state.id}`}>
            Open their profile
          </Link>
          <button type="button" className="btn" onClick={again}>
            Onboard another
          </button>
        </div>
      </div>
    );
  }

  const priceSave = prices ? packSaving(prices) : null;

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <nav className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Steps">
        {steps.map((s, i) => (
          <button
            key={s}
            type="button"
            className={`btn small${i === at ? " primary" : ""}`}
            aria-current={i === at ? "step" : undefined}
            onClick={() => (i < at ? setStep(i) : i === at + 1 ? next() : undefined)}
            disabled={i > at + 1}
          >
            {i + 1}. {NAMES[s]}
          </button>
        ))}
      </nav>

      <form ref={formRef} onSubmit={submit} className="stack">
        <input type="hidden" name="coaching" value={type} />
        <input type="hidden" name="fill" value={send ? "send" : "together"} />

        {/* 1. Client and type */}
        <section className="card stack" data-step="client" hidden={!is("client")}>
          <h2>Who are they, and how will you coach them?</h2>
          <div className="choices" role="radiogroup" aria-label="How you coach them">
            {COACHING_TYPES.map((t) => (
              <label key={t.value} className="choice">
                <input type="radio" name="_type" checked={type === t.value} onChange={() => setType(t.value)} />
                {t.label}
                <small>{t.hint}</small>
              </label>
            ))}
          </div>
          <div className="grid2">
            <label className="field">
              Name
              <input className="ctl" name="full_name" required maxLength={120} autoComplete="off" />
            </label>
            <label className="field">
              Email
              <input className="ctl" name="email" type="email" required autoComplete="off" />
              <span className="hint small">How they sign in.</span>
            </label>
            <label className="field">
              <span>
                Mobile <span className="hint">(optional)</span>
              </span>
              <input className="ctl" name="phone" type="tel" autoComplete="off" />
            </label>
            {!send || type !== "online" ? (
              <label className="field">
                Date of birth
                <input className="ctl" name="date_of_birth" type="date" required max={new Date().toISOString().slice(0, 10)} />
              </label>
            ) : null}
          </div>
          {!send || type !== "online" ? (
            <>
              <fieldset style={fs}>
                <legend className="small" style={legend}>
                  Sex
                </legend>
                <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
                  {[
                    ["female", "Female"],
                    ["male", "Male"],
                  ].map(([v, l]) => (
                    <label key={v} className="choice">
                      <input type="radio" name="sex" value={v} required />
                      {l}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="field">
                Where do they live?
                <select className="ctl" name="country" required defaultValue="">
                  <option value="" disabled>
                    Choose a country
                  </option>
                  {COUNTRIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <span className="hint small">Sets their food database and units. Their time zone starts as yours.</span>
              </label>
            </>
          ) : null}
          {type === "online" ? (
            <fieldset style={fs}>
              <legend className="small" style={legend}>
                Who fills in the questionnaire?
              </legend>
              <div className="choices">
                <label className="choice">
                  <input type="radio" name="_fill" checked={!send} onChange={() => setSend(false)} />
                  We&apos;ll do it together now
                  <small>On a call. They just pick a password after.</small>
                </label>
                <label className="choice">
                  <input type="radio" name="_fill" checked={send} onChange={() => setSend(true)} />
                  Send them the link
                  <small>You still do the consult. They answer the rest, same as signing up.</small>
                </label>
              </div>
            </fieldset>
          ) : null}
        </section>

        {/* 2. Consult (coach only) */}
        <section className="card stack" data-step="consult" hidden={!is("consult")}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h2>Consult</h2>
            <span className="muted small">Only you see this.</span>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }} role="tablist" aria-label="Consult sections">
            {CONSULT.map((sec, i) => (
              <button key={sec.id} type="button" role="tab" aria-selected={i === cs} className={`btn small${i === cs ? " primary" : ""}`} onClick={() => setCs(i)}>
                {sec.label}
              </button>
            ))}
          </div>
          {CONSULT.map((sec, i) => (
            <div key={sec.id} className="stack" hidden={i !== cs} role="tabpanel">
              {sec.questions.map((q) =>
                q.kind === "scale" ? (
                  <fieldset key={q.id} style={fs}>
                    <legend className="small" style={legend}>
                      {q.q}
                    </legend>
                    <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                      {Array.from({ length: 10 }, (_, n) => n + 1).map((n) => (
                        <label key={n} className="choice" style={{ minWidth: 40, alignItems: "center", padding: "8px 0" }}>
                          <input type="radio" name={`consult_${q.id}`} value={n} />
                          {n}
                        </label>
                      ))}
                    </div>
                    {q.hint ? <span className="fine">{q.hint}</span> : null}
                  </fieldset>
                ) : (
                  <label key={q.id} className="field">
                    {q.q}
                    <textarea className="ctl" name={`consult_${q.id}`} rows={2} maxLength={2000} />
                  </label>
                ),
              )}
              {sec.id === "takeaways" ? <p className="fine">These sit at the top of their profile, so you see their why every time you write a plan or reply.</p> : null}
            </div>
          ))}
        </section>

        {/* 3. Goal */}
        {has("goal") ? (
          <section className="card stack" data-step="goal" hidden={!is("goal")}>
            <h2>Goal</h2>
            <div className="choices" role="radiogroup" aria-label="Goal" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
              {GOALS.filter((g) => !("retired" in g)).map((g) => (
                <label key={g.value} className="choice">
                  <input type="radio" name="goal" value={g.value} required onChange={() => { setGoal(g.value); if (g.value === "competition") setCompetes("yes"); }} />
                  {g.label}
                  <small>{g.hint}</small>
                </label>
              ))}
            </div>
            <label className="field">
              <span>
                More detail <span className="hint">(optional)</span>
              </span>
              <textarea className="ctl" name="goal_detail" rows={2} />
            </label>
            <div className="grid2">
              <label className="field">
                <span>
                  {competes === "yes" ? "Show date" : "Date they're working towards"} <span className="hint">(optional)</span>
                </span>
                <input className="ctl" type="date" name="goal_date" />
              </label>
              <label className="field">
                Do they compete?
                <select className="ctl" name="competes" value={competes} onChange={(e) => setCompetes(e.target.value)}>
                  <option value="no">No</option>
                  <option value="yes">Yes, or plan to</option>
                </select>
              </label>
              {competes === "yes" ? (
                <>
                  <label className="field">
                    Phase
                    <select className="ctl" name="comp_phase" defaultValue={goal === "muscle" ? "offseason" : "prep"}>
                      {COMP_PHASES.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Federation
                    <select className="ctl" name="federation" defaultValue="">
                      <option value="">Not decided yet</option>
                      {FEDERATIONS.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Class
                    <select className="ctl" name="division" defaultValue="">
                      <option value="">Not decided yet</option>
                      {DIVISIONS.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : null}
              <label className="field">
                <span>
                  Height (cm) <span className="hint">(optional)</span>
                </span>
                <input className="ctl num" name="height_cm" type="number" inputMode="decimal" min={100} max={250} step="0.1" />
              </label>
              <label className="field">
                <span>
                  Weight today (kg) <span className="hint">(optional)</span>
                </span>
                <input className="ctl num" name="start_weight_kg" type="number" inputMode="decimal" min={30} max={300} step="0.1" />
              </label>
            </div>
            {type === "in_person" ? <ExperienceFields /> : null}
          </section>
        ) : null}

        {/* 4. Training (online / both) */}
        {has("training") ? (
          <section className="card stack" data-step="training" hidden={!is("training")}>
            <h2>Training and where they train</h2>
            <div className="stack" style={{ gap: 6 }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{type === "both" ? "Days they train on their own" : "Which days do they usually train?"}</span>
              <DayPicker value={trainDays} onChange={setTrainDays} name="train_days" />
              {type === "both" ? <p className="fine">Sessions with you go on the Sessions step. Their programme fills these days.</p> : null}
            </div>
            <div className="grid2">
              <label className="field">
                Time per session
                <select className="ctl" name="session_minutes" defaultValue="60">
                  {[30, 45, 60, 75, 90, 120].map((n) => (
                    <option key={n} value={n}>
                      {n} minutes
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Name of their gym
                <input className="ctl" name="gym_name" placeholder="For example: PureGym Leeds, or Home" maxLength={80} />
              </label>
            </div>
            <div className="choices">
              {(Object.keys(GYM_PRESETS) as (keyof typeof GYM_PRESETS)[]).filter((p) => p !== "none").map((p) => (
                <label key={p} className="choice">
                  <input type="radio" name="gym_preset" value={p} defaultChecked={p === "big"} />
                  {GYM_PRESETS[p].label}
                  <small>{GYM_PRESETS[p].hint}</small>
                </label>
              ))}
            </div>
            <ExperienceFields />
          </section>
        ) : null}

        {/* 5. Food */}
        {has("food") ? (
          <section className="card stack" data-step="food" hidden={!is("food")}>
            <h2>Food</h2>
            <div className="choices">
              {NUTRITION_STYLES.map((n) => (
                <label key={n.value} className="choice">
                  <input type="radio" name="nutrition_style" value={n.value} defaultChecked={n.value === "unsure"} />
                  {withCoach(n.label, "you")}
                </label>
              ))}
            </div>
            <fieldset style={fs}>
              <legend className="small" style={legend}>
                How do they eat?
              </legend>
              <div className="choices">
                {EATS.map((e) => (
                  <label key={e.value} className="choice">
                    <input type="radio" name="eats" value={e.value} defaultChecked={e.value === "everything"} />
                    {e.label}
                    <small>{e.sub}</small>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset style={fs}>
              <legend className="small" style={legend}>
                Allergies or intolerances
              </legend>
              <div className="choices tight">
                {ALLERGIES.map((a) => (
                  <label key={a.value} className="choice">
                    <input type="checkbox" name="allergies" value={a.value} />
                    {a.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="field">
              <span>
                Anything else about food <span className="hint">(optional)</span>
              </span>
              <textarea className="ctl" name="dietary_needs" rows={2} />
            </label>
          </section>
        ) : null}

        {/* 6. Health check and consent */}
        {has("health") ? (
          <section className="card stack" data-step="health" hidden={!is("health")}>
            <h2>Health check</h2>
            {SCREENING.map((q) => (
              <fieldset key={q.key} style={fs}>
                <legend className="small" style={{ ...legend, marginBottom: 6 }}>
                  {q.q}
                </legend>
                <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
                  {["no", "yes"].map((v) => (
                    <label key={v} className="choice">
                      <input type="radio" name={`screen_${q.key}`} value={v} required />
                      {v === "yes" ? "Yes" : "No"}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <label className="field">
              <span>
                Details of any yes answers <span className="hint">(optional)</span>
              </span>
              <textarea className="ctl" name="screening_details" rows={2} />
            </label>
            <h3 style={{ marginTop: 6 }}>Their consent</h3>
            <p className="muted small" style={{ margin: 0 }}>
              {type === "online" ? "Read these out on the call." : "Hand them your phone or tablet for this part."}
            </p>
            <label className="check">
              <input type="checkbox" name="consent_privacy" required />
              <span>
                I&apos;ve read and agree to the <Link href="/privacy" target="_blank">privacy policy</Link>.
              </span>
            </label>
            <label className="check">
              <input type="checkbox" name="consent_health" required />
              <span>{COACH_NAME} can use my health details to coach me safely.</span>
            </label>
            <label className="check">
              <input type="checkbox" name="consent_photos" />
              <span>Store my progress photos (only {COACH_NAME} sees them).</span>
            </label>
            <label className="check">
              <input type="checkbox" name="consent_marketing" />
              <span>Ask me before ever using my photos or results to promote the business.</span>
            </label>
            <label className="field">
              Type your name to sign
              <input className="ctl" name="signed_name" required maxLength={120} autoComplete="off" />
            </label>
          </section>
        ) : null}

        {/* 7. Sessions */}
        {has("sessions") ? (
          <section className="card stack" data-step="sessions" hidden={!is("sessions")}>
            <h2>Sessions with you</h2>
            <input type="hidden" name="sess_mode" value={sessMode} />
            <div className="choices">
              <label className="choice">
                <input type="radio" name="_sess" checked={sessMode === "fixed"} onChange={() => setSessMode("fixed")} />
                Same times each week
              </label>
              <label className="choice">
                <input type="radio" name="_sess" checked={sessMode === "book"} onChange={() => setSessMode("book")} />
                Book each one as we go
              </label>
            </div>
            {sessMode === "fixed" ? (
              <div className="stack" style={{ gap: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>Which days?</span>
                <DayPicker value={sessDays} onChange={setSessDays} name="sess_days" />
              </div>
            ) : (
              <label className="field">
                <span>
                  First session <span className="hint">(optional)</span>
                </span>
                <input className="ctl" type="date" name="sess_next_on" />
              </label>
            )}
            <div className="grid2">
              <label className="field">
                Time
                <input className="ctl" type="time" name="sess_time" defaultValue="07:00" required />
              </label>
              <label className="field">
                Length
                <select className="ctl" name="sess_minutes" defaultValue={String(prices?.minutes ?? 45)}>
                  {[30, 45, 60, 75, 90].map((n) => (
                    <option key={n} value={n}>
                      {n} minutes
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Where
                <input className="ctl" name="sess_place" maxLength={80} placeholder="Gym name" />
              </label>
              <label className="field">
                Late cancellation: under how many hours counts as a session?
                <select className="ctl" name="sess_late" defaultValue="24">
                  {[0, 12, 24, 48].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "No rule" : `${n} hours`}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="fine">You log sessions with them from Log a workout on their profile, like now. Each one counts off their pack.</p>
          </section>
        ) : null}

        {/* 8. Check-ins */}
        {has("checkins") ? (
          <section className="card stack" data-step="checkins" hidden={!is("checkins")}>
            <h2>Check-ins</h2>
            <div className="grid2">
              <label className="field">
                How often
                <select className="ctl" name="checkin_weeks" defaultValue={type === "both" ? "2" : "1"}>
                  <option value="1">Every week</option>
                  <option value="2">Every two weeks</option>
                </select>
              </label>
              <label className="field">
                Day
                <select className="ctl" name="checkin_day" defaultValue="7">
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i + 1}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {type === "both" ? <p className="fine">You see them in person, so every two weeks is usually plenty.</p> : null}
          </section>
        ) : null}

        {/* 9. Payment */}
        <section className="card stack" data-step="payment" hidden={!is("payment")}>
          <h2>How they pay</h2>
          {type !== "online" ? (
            <>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{type === "both" ? "Sessions with you" : "Your prices"}</span>
              <div className="grid2">
                <label className="field">
                  One session
                  <input className="ctl num no-play" name="pt_single" inputMode="decimal" required={needPrices} pattern={MONEY} title="An amount, like 75" defaultValue={prices ? String(prices.single / 100) : ""} />
                </label>
                <label className="field">
                  Pack price
                  <input className="ctl num no-play" name="pt_pack" inputMode="decimal" required={needPrices} pattern={MONEY} title="An amount, like 270" defaultValue={prices ? String(prices.pack / 100) : ""} />
                </label>
                <label className="field">
                  Sessions in a pack
                  <input className="ctl num" name="pt_pack_size" type="number" min={2} max={50} required={needPrices} defaultValue={prices?.pack_size ?? 4} />
                </label>
                <label className="field">
                  Currency
                  <select className="ctl" name="pt_currency" value={cur} onChange={(e) => setCur(e.target.value)}>
                    {CURRENCIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="fine no-play">
                Saved for next time.{prices ? ` Now: ${money(prices.single, prices.currency)} a session, or ${prices.pack_size} for ${money(prices.pack, prices.currency)}${priceSave ? ` (${priceSave.toLowerCase()})` : ""}.` : ""}
              </p>
              <input type="hidden" name="pt_choice" value={ptChoice} />
              <div className="choices">
                <label className="choice">
                  <input type="radio" name="_pt" checked={ptChoice === "pack"} onChange={() => setPtChoice("pack")} />
                  A pack
                  <small>Counts down as you log sessions</small>
                </label>
                <label className="choice">
                  <input type="radio" name="_pt" checked={ptChoice === "single"} onChange={() => setPtChoice("single")} />
                  One session
                  <small>Pay as you go</small>
                </label>
                <label className="choice">
                  <input type="radio" name="_pt" checked={ptChoice === "none"} onChange={() => setPtChoice("none")} />
                  Not yet
                  <small>Add it from their profile</small>
                </label>
              </div>
              {ptChoice !== "none" ? (
                <>
                  <input type="hidden" name="pt_method" value={ptMethod} />
                  <div className="choices">
                    {cardOk ? (
                      <label className="choice">
                        <input type="radio" name="_ptm" checked={ptMethod === "card"} onChange={() => setPtMethod("card")} />
                        Card in the app
                        <small>They pay from their Home screen</small>
                      </label>
                    ) : null}
                    <label className="choice">
                      <input type="radio" name="_ptm" checked={ptMethod === "bank"} onChange={() => setPtMethod("bank")} />
                      Bank transfer
                      <small>You tick it off when it arrives</small>
                    </label>
                  </div>
                  {ptMethod === "bank" ? (
                    <label className="check">
                      <input type="checkbox" name="pt_paid" />
                      <span>Already paid</span>
                    </label>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
          {type !== "in_person" ? (
            <>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{type === "both" ? "Online coaching" : "Package"}</span>
              <label className="field">
                Package
                <select className="ctl" name="package" defaultValue="">
                  <option value="">No package</option>
                  {packages.map((p) => (
                    <option key={p.id} value={p.id} className="no-play">
                      {p.line}
                    </option>
                  ))}
                </select>
              </label>
              <input type="hidden" name="pay_method" value={payMethod} />
              <div className="choices">
                {(
                  [
                    ["card", "Card in the app"],
                    ["bank", "Bank transfer"],
                    ["none", "Not in the app"],
                  ] as const
                ).map(([v, l]) => (
                  <label key={v} className="choice">
                    <input type="radio" name="_pm" checked={payMethod === v} onChange={() => setPayMethod(v)} />
                    {l}
                  </label>
                ))}
              </div>
              {type === "both" ? <p className="fine">Two things to pay for: the online package and their sessions, each counted separately.</p> : null}
            </>
          ) : null}
        </section>

        {/* 10. App (in person) */}
        {has("app") ? (
          <section className="card stack" data-step="app" hidden={!is("app")}>
            <h2>What do they get in the app?</h2>
            <input type="hidden" name="app" value={app} />
            <div className="choices">
              <label className="choice">
                <input type="radio" name="_app" checked={app === "app"} onChange={() => setApp("app")} />
                Give them the app
                <small>Next session, sessions left and what you log together, plus what you tick</small>
              </label>
              <label className="choice">
                <input type="radio" name="_app" checked={app === "none"} onChange={() => setApp("none")} />
                No app
                <small>You keep their records. No invite link.</small>
              </label>
            </div>
            {app === "app" ? (
              <fieldset style={fs}>
                <legend className="small" style={legend}>
                  Tick what they get. Everything else is hidden from them.
                </legend>
                <div className="choices">
                  {APP_TICKS.map((t) => (
                    <label key={t.value} className="choice">
                      <input
                        type="checkbox"
                        name="ticks"
                        value={t.value}
                        checked={ticks.includes(t.value)}
                        onChange={(e) => setTicks((c) => (e.target.checked ? [...c, t.value] : c.filter((x) => x !== t.value)))}
                      />
                      {t.label}
                      <small>{t.hint}</small>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            {ticks.includes("checkins") && app === "app" ? (
              <div className="grid2">
                <label className="field">
                  Check-ins every
                  <select className="ctl" name="checkin_weeks" defaultValue="2">
                    <option value="1">Week</option>
                    <option value="2">Two weeks</option>
                  </select>
                </label>
                <label className="field">
                  On
                  <select className="ctl" name="checkin_day" defaultValue="7">
                    {WEEKDAYS.map((d, i) => (
                      <option key={d} value={i + 1}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
            <p className="fine">Change any of these later under Features on their profile.</p>
          </section>
        ) : null}

        {state.error && !state.id ? (
          <p className="alert error" role="alert">
            {state.error}
          </p>
        ) : null}

        <div className="row" style={{ justifyContent: "space-between" }}>
          {at > 0 ? (
            <button type="button" className="btn" onClick={() => setStep(at - 1)}>
              Back
            </button>
          ) : (
            <span />
          )}
          {/* Separate keys: without them React turns Next into Add client mid-tap, and the same tap adds the client. */}
          {last ? (
            <button key="add" className="btn primary" disabled={pending} aria-busy={pending}>
              {pending ? "Adding…" : "Add client"}
            </button>
          ) : (
            <button key="next" type="button" className="btn primary" onClick={next}>
              Next
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function ExperienceFields() {
  return (
    <div className="grid2">
      <label className="field">
        Training experience
        <select className="ctl" name="experience" defaultValue="">
          <option value="">Choose one</option>
          {EXPERIENCE.map((e) => (
            <option key={e.value} value={e.value}>
              {e.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>
          Injuries or exercises they can&apos;t do <span className="hint">(optional)</span>
        </span>
        <input className="ctl" name="injuries" maxLength={2000} />
      </label>
    </div>
  );
}
