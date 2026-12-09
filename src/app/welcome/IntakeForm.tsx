"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { saveIntake } from "@/app/actions/intake";
import { BodyPicker } from "./BodyPicker";
import { DayPicker } from "@/components/TrainDays";
import { backToBack, pairText } from "@/lib/training-days";
import {
  ALLERGIES,
  CLASS_FOCUS,
  COMP_PHASES,
  EATS,
  COUNTRIES,
  DIVISIONS,
  EQUIPMENT,
  EQUIPMENT_GROUPS,
  EXPERIENCE,
  FEDERATIONS,
  GOALS,
  GYM_PRESETS,
  INJURY_AREAS,
  MAX_FOCUS_AREAS,
  NUTRITION_STYLES,
  SCREENING,
  programmeClass,
  type EquipmentKey,
} from "@/lib/options";
import { useBrand } from "@/components/BrandProvider";
import { withCoach } from "@/lib/brand";

const STEPS = ["About you", "Your goal", "Training", "Where you train", "Food", "Health", "Your consent"];

export function IntakeForm({ firstName, start = "apply" }: { firstName: string; start?: "trial" | "apply" | "self" }) {
  const { BRAND_NAME, COACH_NAME, HIM, HIS } = useBrand();
  const trial = start === "trial";
  // Trials and self-guided both get plans sized from their height and weight straight away.
  const sized = start !== "apply";
  const [state, action, pending] = useActionState(saveIntake, undefined);
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState("");
  const [competes, setCompetes] = useState("no");
  const [phase, setPhase] = useState("");
  const [preset, setPreset] = useState<keyof typeof GYM_PRESETS>("big");
  const [kit, setKit] = useState<EquipmentKey[]>(GYM_PRESETS.big.kit);
  const [screen, setScreen] = useState<Record<string, string>>({});
  const [tz, setTz] = useState("");
  const [sex, setSex] = useState("");
  // The days they usually train (0056). The number of days a week comes from these.
  const [trainDays, setTrainDays] = useState<number[]>([]);
  const [daysErr, setDaysErr] = useState(false);
  const [division, setDivision] = useState("");
  const [areas, setAreas] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const toggleArea = (v: string) => setAreas((cur) => (cur.includes(v) ? cur.filter((a) => a !== v) : cur.length >= MAX_FOCUS_AREAS ? cur : [...cur, v]));
  const formRef = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, [step]);

  const flagged = Object.values(screen).includes("yes");
  // Serious answers wait for Adam's OK; the others tick "fit to train" and carry on (0044).
  const serious = SCREENING.some((s) => s.serious && screen[s.key] === "yes");
  const otherYes = SCREENING.some((s) => !s.serious && screen[s.key] === "yes");

  function next() {
    const section = formRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    const fields = section ? Array.from(section.querySelectorAll<HTMLInputElement>("input,select,textarea")) : [];
    for (const f of fields) {
      if (!f.checkValidity()) {
        f.reportValidity();
        return;
      }
    }
    if (section?.querySelector(".wdp") && !trainDays.length) {
      setDaysErr(true);
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function pickPreset(p: keyof typeof GYM_PRESETS) {
    setPreset(p);
    setKit(GYM_PRESETS[p].kit);
  }

  return (
    <div className="stack" ref={top}>
      <div className="stack" style={{ gap: 8 }}>
        <span className="eyebrow">
          Step {step + 1} of {STEPS.length} · {STEPS[step]}
        </span>
        <div className="steps" aria-hidden="true">
          {STEPS.map((s, i) => (
            <i key={s} className={i <= step ? "on" : ""} />
          ))}
        </div>
      </div>

      <form ref={formRef} action={action} className="stack" noValidate={false}>
        <input type="hidden" name="time_zone" value={tz} />
        <input type="hidden" name="start" value={start} />

        {/* 1. About you */}
        <section className="card" data-step="0" hidden={step !== 0}>
          <h2>Hi {firstName}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            A few basics first. Only {COACH_NAME} can see your answers.
          </p>
          <div className="grid2">
            <label className="field">
              Date of birth
              <input className="ctl" type="date" name="date_of_birth" required max={new Date().toISOString().slice(0, 10)} />
            </label>
            <label className="field">
              <span>Mobile <span className="hint">(optional)</span></span>
              <input className="ctl" type="tel" name="phone" autoComplete="tel" />
            </label>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
              Sex
            </legend>
            <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
              {[
                ["female", "Female"],
                ["male", "Male"],
              ].map(([v, l]) => (
                <label key={v} className="choice">
                  <input type="radio" name="sex" value={v} required checked={sex === v} onChange={() => setSex(v)} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            Where do you live?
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
            <span className="hint small">This sets your food database and units. Your time zone is {tz || "detected automatically"}.</span>
          </label>
        </section>

        {/* 2. Goal */}
        <section className="card" data-step="1" hidden={step !== 1}>
          <h2>What&apos;s the main goal?</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Pick the one that matters most right now. You can say more below.
          </p>
          <div className="choices" role="radiogroup" aria-label="Goal" style={{ gridTemplateColumns: "1fr" }}>
            {GOALS.filter((g) => !("retired" in g)).map((g) => (
              <label key={g.value} className="choice">
                <input type="radio" name="goal" value={g.value} required onChange={() => { setGoal(g.value); if (g.value === "competition") setCompetes("yes"); }} />
                {g.label}
                <small>{g.hint}</small>
              </label>
            ))}
          </div>
          {goal && goal !== "competition" && competes !== "yes" ? (
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
              <legend className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
                Where do you want to improve most? <span className="hint">(optional)</span>
              </legend>
              <p className="muted small" style={{ margin: 0 }}>
                Tap up to two areas and your programme gives them more work.
              </p>
              <BodyPicker sex={sex} picked={areas} onToggle={toggleArea} />
            </fieldset>
          ) : null}
          <label className="field">
            <span>Tell {COACH_NAME} a bit more <span className="hint">(optional)</span></span>
            <textarea className="ctl" name="goal_detail" placeholder="For example: drop 8 kg for my sister's wedding, or my first bikini show next spring" />
          </label>
          {competes !== "yes" ? (
            <label className="field">
              <span>Is there a date you&apos;re working towards? <span className="hint">(optional)</span></span>
              <input className="ctl" type="date" name="goal_date" />
            </label>
          ) : null}
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
              Do you compete, or plan to?
            </legend>
            <div className="choices">
              {[
                ["yes", "Yes"],
                ["no", "No"],
              ].map(([v, l]) => (
                <label key={v} className="choice">
                  <input type="radio" name="competes" value={v} checked={competes === v} onChange={() => setCompetes(v)} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          {competes === "yes" ? (
            <>
              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
                <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Which phase are you in?
                </legend>
                <div className="choices">
                  {COMP_PHASES.map((p) => (
                    <label key={p.value} className="choice">
                      <input type="radio" name="comp_phase" value={p.value} required checked={phase === p.value} onChange={() => setPhase(p.value)} />
                      {p.label}
                      <small>{p.hint}</small>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="field">
                <span>
                  Show date <span className="hint">({phase === "offseason" ? "optional, if you've picked one" : "optional, leave blank if it's not set yet"})</span>
                </span>
                <input className="ctl" type="date" name="goal_date" />
              </label>
              <div className="grid2">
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
                  <select className="ctl" name="division" value={division} onChange={(e) => setDivision(e.target.value)}>
                    <option value="">Not decided yet</option>
                    {DIVISIONS.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
                {(() => {
                  const focuses = CLASS_FOCUS[programmeClass(division, sex) ?? ""];
                  return focuses ? (
                    <label className="field" style={{ gridColumn: "1 / -1" }}>
                      The area you most want to bring up
                      <select className="ctl" name="focus" defaultValue={focuses[0]} key={division + sex}>
                        {focuses.map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                  ) : null;
                })()}
              </div>
            </>
          ) : null}
          {goal === "competition" && competes === "no" ? <p className="alert small">You picked competing as your goal, so we&apos;ve assumed you compete.</p> : null}
        </section>

        {/* 3. Training */}
        <section className="card" data-step="2" hidden={step !== 2}>
          <h2>Your training</h2>
          <div className="grid2">
            <label className="field">
              <span>Height (cm){sized ? null : <span className="hint"> (optional)</span>}</span>
              <input className="ctl num" name="height_cm" required={sized} inputMode="decimal" type="number" min={100} max={250} step="0.1" />
            </label>
            <label className="field">
              <span>Weight today (kg){sized ? null : <span className="hint"> (optional)</span>}</span>
              <input className="ctl num" name="start_weight_kg" required={sized} inputMode="decimal" type="number" min={30} max={300} step="0.1" />
            </label>
            <label className="field">
              Time per session
              <select className="ctl" name="session_minutes" required defaultValue="60">
                {[30, 45, 60, 75, 90, 120].map((n) => (
                  <option key={n} value={n}>
                    {n} minutes
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Which days do you usually train?</span>
            <DayPicker
              value={trainDays}
              name="train_days"
              onChange={(d) => {
                setTrainDays(d);
                setDaysErr(false);
              }}
            />
            <input type="hidden" name="days_per_week" value={trainDays.length || ""} />
            {daysErr ? (
              <p className="alert error small" role="alert" style={{ margin: 0 }}>
                Tick the days you usually train.
              </p>
            ) : trainDays.length ? (
              <p className="fine">
                {trainDays.length} day{trainDays.length > 1 ? "s" : ""} a week.
                {(() => {
                  const b = backToBack(trainDays);
                  if (!b.length) return null;
                  return b.length === 1
                    ? ` ${pairText(b[0][0], b[0][1])} are back to back, so they'll never train the same muscles.`
                    : " Where days are back to back, they won't train the same muscles if we can help it.";
                })()}
              </p>
            ) : (
              <p className="fine">Pick the days you can most often get to train. You can change them later.</p>
            )}
          </div>
          <label className="field">
            How long have you been training?
            <select className="ctl" name="experience" required defaultValue="">
              <option value="" disabled>
                Choose one
              </option>
              {EXPERIENCE.map((e) => (
                <option key={e.value} value={e.value}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Any injuries, aches or exercises you can&apos;t do? <span className="hint">(optional)</span></span>
            <textarea className="ctl" name="injuries" placeholder="For example: left shoulder clicks on overhead pressing" />
          </label>
        </section>

        {/* 4. Gym */}
        <section className="card" data-step="3" hidden={step !== 3}>
          <h2>Where you train</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {COACH_NAME} builds your sessions around the kit you actually have. You can add more gyms later.
          </p>
          <label className="field">
            Name of your gym
            <input className="ctl" name="gym_name" required defaultValue="" placeholder="For example: PureGym Leeds, or Home" />
          </label>
          <input type="hidden" name="gym_preset" value={preset} />
          <div className="choices">
            {(Object.keys(GYM_PRESETS) as (keyof typeof GYM_PRESETS)[]).map((p) => (
              <label key={p} className="choice">
                <input type="radio" name="_preset" checked={preset === p} onChange={() => pickPreset(p)} />
                {GYM_PRESETS[p].label}
                <small>{GYM_PRESETS[p].hint}</small>
              </label>
            ))}
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
              Untick anything your gym doesn&apos;t have ({kit.length} ticked)
            </legend>
            {EQUIPMENT_GROUPS.map((g) => (
              <div key={g.label} className="kitgroup">
                <p className="kitgroup-head">{g.label}</p>
                <div className="choices">
                  {g.keys.map((k) => (
                    <label key={k} className="check">
                      <input
                        type="checkbox"
                        name="equipment"
                        value={k}
                        checked={kit.includes(k)}
                        onChange={(e) => setKit((cur) => (e.target.checked ? [...cur, k] : cur.filter((x) => x !== k)))}
                      />
                      {EQUIPMENT[k]}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
          <p className="muted small" style={{ margin: 0 }}>
            Got kit that isn&apos;t listed? You&apos;ll be able to add it with a photo once you&apos;re in the app.
          </p>
        </section>

        {/* 5. Food */}
        <section className="card" data-step="4" hidden={step !== 4}>
          <h2>Food</h2>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
              How would you like to do nutrition?
            </legend>
            <div className="choices">
              {NUTRITION_STYLES.map((n) => (
                <label key={n.value} className="choice">
                  <input type="radio" name="nutrition_style" value={n.value} required />
                  {withCoach(n.label, COACH_NAME)}
                </label>
              ))}
            </div>
          </fieldset>
          <h3 style={{ marginTop: 6 }}>Dietary requirements</h3>
          <p className="muted small" style={{ margin: 0 }}>
            So your plan and food swaps only ever show things you can eat.
          </p>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
              How do you eat?
            </legend>
            <div className="choices">
              {EATS.map((e) => (
                <label key={e.value} className="choice">
                  <input type="radio" name="eats" value={e.value} required defaultChecked={e.value === "everything"} />
                  {e.label}
                  <small>{e.sub}</small>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
              Allergies or intolerances <span className="muted" style={{ fontWeight: 400 }}>(tap any that apply)</span>
            </legend>
            <div className="choices tight">
              {ALLERGIES.map((a) => (
                <label key={a.value} className="choice">
                  <input
                    type="checkbox"
                    name="allergies"
                    value={a.value}
                    checked={allergies.includes(a.value)}
                    onChange={(ev) => setAllergies((cur) => (ev.target.checked ? [...cur, a.value] : cur.filter((x) => x !== a.value)))}
                  />
                  {a.label}
                </label>
              ))}
            </div>
          </fieldset>
          {allergies.length > 0 ? (
            <p className="alert small" style={{ margin: 0 }}>
              {start === "self"
                ? allergies.includes("coeliac")
                  ? `Thanks. ${COACH_NAME} will check your food plan ${HIM}self before it goes live, so it's safe for you.`
                  : "Thanks. Foods with these in are swapped out of your plan for safe ones. Always check labels too."
                : `Thanks. ${COACH_NAME} will check your food plan ${HIM}self before it goes live, so it's safe for you.`}
            </p>
          ) : null}
          <label className="field">
            <span>
              Anything else? <span className="hint">(optional)</span>
            </span>
            <textarea className="ctl" name="dietary_needs" placeholder="For example: no pork, hate mushrooms, low FODMAP" />
          </label>
          {sex === "female" ? (
          <label className="check">
            <input type="checkbox" name="cycle_tracking" />
            <span>
              Track my menstrual cycle in the app, so {COACH_NAME} can account for it in check-ins.{" "}
              <span className="muted">Optional. You can switch it off at any time.</span>
            </span>
          </label>
          ) : null}
        </section>

        {/* 6. Health screening */}
        <section className="card" data-step="5" hidden={step !== 5}>
          <h2>Health check</h2>
          <p className="muted small" style={{ margin: 0 }}>
            These questions help keep you safe. Answering yes doesn&apos;t stop you joining. It just means {COACH_NAME} may ask you to check with your GP first.
          </p>
          {SCREENING.map((s) => (
            <fieldset key={s.key} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
              <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                {s.q}
              </legend>
              <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
                {["no", "yes"].map((v) => (
                  <label key={v} className="choice">
                    <input type="radio" name={`screen_${s.key}`} value={v} required onChange={() => setScreen((c) => ({ ...c, [s.key]: v }))} />
                    {v === "yes" ? "Yes" : "No"}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {screen.joints === "yes" ? (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
              <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                Where is it? <span className="hint">(tick any)</span>
              </legend>
              <div className="choices">
                {INJURY_AREAS.map((a) => (
                  <label key={a.value} className="choice">
                    <input type="checkbox" name="injury_areas" value={a.value} />
                    {a.label}
                  </label>
                ))}
              </div>
              {start !== "apply" ? <span className="muted small">Your programme swaps out exercises that load these areas.</span> : null}
            </fieldset>
          ) : null}
          {flagged ? (
            <label className="field">
              Tell {COACH_NAME} a little more about your yes answers
              <textarea className="ctl" name="screening_details" required />
            </label>
          ) : null}
          {serious ? (
            start === "apply" ? null : (
              <p className="alert small" style={{ margin: 0 }}>
                {start === "self"
                  ? `Thanks for being honest. ${COACH_NAME} will check your answers before your plan starts, to make sure self-guided is right for you. Nothing is charged while you wait.`
                  : `Thanks for being honest. ${COACH_NAME} will check your answers before your plan is given.`}
              </p>
            )
          ) : otherYes ? (
            <label className="check">
              <input type="checkbox" name="fit_to_train" required />
              <span>I&apos;m fit to train. I&apos;ve checked with my GP or physio if I&apos;m unsure, and I&apos;ll stop any exercise that causes pain.</span>
            </label>
          ) : null}
        </section>

        {/* 7. Consent */}
        <section className="card" data-step="6" hidden={step !== 6}>
          <h2>Your consent</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Your weight, photos, health answers and cycle details are health data, which the law protects more strictly. {COACH_NAME} needs your clear consent to use them.
          </p>
          <label className="check">
            <input type="checkbox" name="consent_privacy" required />
            <span>
              I&apos;ve read the{" "}
              <Link href="/privacy" target="_blank">
                privacy policy
              </Link>
              .
            </span>
          </label>
          <label className="check">
            <input type="checkbox" name="consent_health" required />
            <span>I agree to {BRAND_NAME} using my health details, including my answers here, to coach me.</span>
          </label>
          <label className="check">
            <input type="checkbox" name="consent_photos" />
            <span>
              I agree to store my progress and posing photos in the app, so only {COACH_NAME} and I can see them. <span className="muted">Optional, but {COACH_NAME} can&apos;t check your progress photos without it.</span>
            </span>
          </label>
          <label className="check">
            <input type="checkbox" name="consent_marketing" />
            <span>
              {COACH_NAME} can ask me before using any of my photos or results in {HIS} marketing. <span className="muted">Optional. Nothing is ever used without asking first.</span>
            </span>
          </label>
          {trial ? (
            <label className="check">
              <input type="checkbox" name="consent_contact" />
              <span>
                {COACH_NAME} can get in touch after my trial with offers and news. <span className="muted">Optional. Leave it unticked and you won&apos;t hear from us once your trial ends.</span>
              </span>
            </label>
          ) : null}
          {trial ? (
            <p className="muted small" style={{ margin: 0 }}>
              Your trial lasts 14 days. If you don&apos;t join after it, your account and everything in it is deleted 30 days after the trial ends.
            </p>
          ) : null}
          {start === "self" ? (
            <p className="muted small" style={{ margin: 0 }}>
              Next you&apos;ll see the plan picked for you, then add your card. Nothing is taken for 7 days. If any of your health answers were a yes, your answers go to {COACH_NAME} as a coaching application instead, as self-guided isn&apos;t the right fit.
            </p>
          ) : null}
          <p className="muted small" style={{ margin: 0 }}>
            You can change any of these later in your settings.
          </p>
        </section>

        {state?.error ? (
          <p className="alert error" role="alert">
            {state.error}
          </p>
        ) : null}

        <div className="row" style={{ justifyContent: "space-between" }}>
          {step > 0 ? (
            <button type="button" className="btn" onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
          ) : (
            <span />
          )}
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn primary" onClick={next}>
              Next
            </button>
          ) : (
            <button type="submit" className="btn primary" disabled={pending}>
              {pending ? "Saving…" : trial ? "Start my free trial" : start === "self" ? "See my plan" : `Send to ${COACH_NAME}`}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
