"use client";

import Link from "next/link";
import { useRef, useState } from "react";

export type PickPlan = {
  key: "prep" | "lifestyle" | "self";
  name: string;
  monthly: number;
  line: string;
  pay: string;
  ticks: readonly string[];
  note?: string;
};

type Step = "list" | "q1" | "q2" | "result";

/** "Which option suits you": two quick questions, then one recommended plan with the right sign-up button. */
export function OptionPicker({ plans, coach, trialDays, trialOpen, selfDays, from }: { plans: PickPlan[]; coach: string; trialDays: number; trialOpen: boolean; selfDays: number; from: string }) {
  const [step, setStep] = useState<Step>("list");
  const [stage, setStage] = useState(false);
  const [pick, setPick] = useState<PickPlan["key"]>("lifestyle");
  const top = useRef<HTMLDivElement>(null);
  const go = (s: Step) => {
    setStep(s);
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const choose = (k: PickPlan["key"]) => {
    setPick(k);
    go("result");
  };
  const join = (start: string) => `/join?start=${start}${from}`;
  const plan = plans.find((p) => p.key === pick)!;
  const coached = plan.key !== "self";

  return (
    <div ref={top} className="stack" style={{ gap: 12, scrollMarginTop: 16 }}>
      {step !== "list" ? (
        <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => go(step === "q2" ? "q1" : "list")}>
          ← Back
        </button>
      ) : null}

      {step === "list" ? (
        <>
          <button type="button" className="btn primary block" onClick={() => go("q1")}>
            Find my option (20 seconds)
          </button>
          <span className="eyebrow" style={{ color: "var(--muted)", marginTop: 6 }}>
            Or pick yourself
          </span>
          {plans.map((p) => (
            <button key={p.key} type="button" className="card door pick-opt" onClick={() => choose(p.key)}>
              <span className="row" style={{ justifyContent: "space-between", alignItems: "baseline", width: "100%" }}>
                <b>{p.name}</b>
                <span>
                  <b className="num">£{p.monthly}</b>
                  <span className="muted small"> / month</span>
                </span>
              </span>
              <span className="muted small">{p.line}</span>
            </button>
          ))}
        </>
      ) : null}

      {step === "q1" ? (
        <>
          <span className="muted small">Question 1 of 2</span>
          <h2>What are you after?</h2>
          <button type="button" className="card door pick-opt" onClick={() => (setStage(true), go("q2"))}>
            <b>Getting on stage</b>
            <span className="muted small">Bikini, wellness, figure, physique and more</span>
          </button>
          <button type="button" className="card door pick-opt" onClick={() => (setStage(false), go("q2"))}>
            <b>Looking and feeling better</b>
            <span className="muted small">Lose fat, build muscle, get fitter</span>
          </button>
        </>
      ) : null}

      {step === "q2" ? (
        <>
          <span className="muted small">Question 2 of 2</span>
          <h2>{stage ? "Is your show booked?" : "How much of me do you want?"}</h2>
          {stage ? (
            <>
              <button type="button" className="card door pick-opt" onClick={() => choose("prep")}>
                <b>Yes, in the next 6 months</b>
                <span className="muted small">Prep, peak week and posing</span>
              </button>
              <button type="button" className="card door pick-opt" onClick={() => choose("lifestyle")}>
                <b>Not yet, building first</b>
                <span className="muted small">Off-season coaching</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className="card door pick-opt" onClick={() => choose("lifestyle")}>
                <b>Weekly check-ins with {coach}</b>
                <span className="muted small">Someone to answer to, who adjusts things as you go</span>
              </button>
              <button type="button" className="card door pick-opt" onClick={() => choose("self")}>
                <b>A great plan, I&apos;ll crack on</b>
                <span className="muted small">It adjusts itself from your check-ins</span>
              </button>
            </>
          )}
        </>
      ) : null}

      {step === "result" ? (
        <>
          <span className="eyebrow">Best fit for you</span>
          <h2 style={{ fontSize: 40, lineHeight: 0.95 }}>{plan.name}</h2>
          <span>
            <b className="num">£{plan.monthly}</b>
            <span className="muted small"> a month. {plan.pay}</span>
          </span>
          <div className="card plan plan-main">
            <ul className="ticks">
              {plan.ticks.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {plan.note ? <span className="muted small">{plan.note}</span> : null}
          </div>
          <Link href={join(coached ? (trialOpen ? "trial" : "apply") : "self")} className="btn primary block">
            {coached ? (trialOpen ? `Try it free for ${trialDays} days` : "Apply for coaching") : `Start ${selfDays} days free`}
          </Link>
          <span className="small muted" style={{ textAlign: "center" }}>
            {coached
              ? trialOpen
                ? "No payment details needed."
                : `${coach} reads your answers and builds your plan, usually within 2 working days.`
              : `Card at the end, nothing taken for ${selfDays} days.`}
          </span>
          {coached && trialOpen ? (
            <Link href={join("apply")} className="small" style={{ textAlign: "center", padding: "6px 0" }}>
              Know it&apos;s for you? Skip the trial and apply
            </Link>
          ) : null}
          <button type="button" className="btn block" onClick={() => go("list")}>
            See all options
          </button>
        </>
      ) : null}
    </div>
  );
}
