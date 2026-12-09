"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { Sheet } from "@/components/home/Sheet";
import { deleteCardioLog } from "@/app/actions/cardio";
import { deleteOwnClass, logClass, updateClass, type ClassResult } from "@/app/actions/classes";
import { CLASS_GROUPS, CLASS_TYPES, classTypeLabel, knownClassType, matchesClass, type ClassType } from "@/lib/classes";
import { WEEKDAYS, weekOf, type CardioLog } from "@/lib/cardio";
import { useBrand } from "@/components/BrandProvider";

export type OwnClass = { id: string; name: string; class_type: string };

const dayOf = (date: string) => WEEKDAYS[(new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7];
const QUICK = [30, 45, 55, 60];

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary block" disabled={pending} aria-busy={pending}>
      {pending ? "Saving…" : label}
    </button>
  );
}

function TypePicker({ value, onChange }: { value: ClassType; onChange: (t: ClassType) => void }) {
  return (
    <>
      <span className="seg-lbl">What kind of class?</span>
      <div className="seg4" role="group" aria-label="What kind of class?">
        {CLASS_TYPES.map((t) => (
          <button key={t.value} type="button" aria-pressed={value === t.value} onClick={() => onChange(t.value)}>
            {t.label}
          </button>
        ))}
      </div>
    </>
  );
}

type Picked = { name: string; type: ClassType; own: boolean };

/** Pick from Your classes, Les Mills, City Fitness and everyday classes, or create your own. */
function Picker({ own, onPick, onOwn }: { own: OwnClass[]; onPick: (p: Picked) => void; onOwn: (q: string) => void }) {
  const { BRAND_SHORT } = useBrand();
  const [q, setQ] = useState("");
  const [more, setMore] = useState<Record<string, boolean>>({});
  const groups = useMemo(() => {
    const mine = { group: "Your classes", classes: own.map((c) => ({ name: c.name, type: c.class_type as ClassType, id: c.id })) };
    return [mine, ...CLASS_GROUPS].map((g) => ({ ...g, classes: g.classes.filter((c) => matchesClass(c, q)) })).filter((g) => g.classes.length);
  }, [own, q]);
  const searching = q.trim().length > 0;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input className="ctl" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. pump, spin, yoga" aria-label="Search classes" />
      <div className="clsscroll">
        {groups.map((g) => {
          const mine = g.group === "Your classes";
          const show = searching || mine || more[g.group] ? g.classes : g.classes.slice(0, 5);
          return (
            <div key={g.group} className="stack" style={{ gap: 5 }}>
              <p className="clsgrp">{g.group}</p>
              <ul className="clspick">
                {show.map((c) => (
                  <li key={c.name}>
                    <button type="button" onClick={() => onPick({ name: c.name, type: c.type, own: false })}>
                      {c.name}
                      <span>{classTypeLabel(c.type)}</span>
                    </button>
                    {"id" in c ? (
                      <form action={deleteOwnClass}>
                        <input type="hidden" name="id" value={String(c.id)} />
                        <button className="link small" aria-label={`Remove ${c.name} from your classes`}>
                          Remove
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
                {show.length < g.classes.length ? (
                  <li>
                    <button type="button" className="more" onClick={() => setMore({ ...more, [g.group]: true })}>
                      + {g.classes.length - show.length} more
                    </button>
                  </li>
                ) : null}
              </ul>
            </div>
          );
        })}
        {!groups.length ? <p className="muted small" style={{ margin: 0 }}>Nothing called that yet. Create it below.</p> : null}
      </div>
      <button type="button" className="btn block" onClick={() => onOwn(q.trim())}>
        + Create your own
      </button>
      <p className="muted" style={{ margin: 0, fontSize: 11 }}>
        Class names belong to their owners. {BRAND_SHORT} isn&apos;t linked to Les Mills or City Fitness.
      </p>
    </div>
  );
}

/** Minutes, how hard and the day. Used to log a class and to fix one. */
function LogForm({ picked, today, log, onDone, onChange }: { picked: Picked; today: string; log?: CardioLog; onDone: () => void; onChange: () => void }) {
  const { COACH_NAME } = useBrand();
  const [state, action] = useActionState<ClassResult, FormData>(log ? updateClass : logClass, null);
  const [type, setType] = useState<ClassType>(picked.type);
  const [mins, setMins] = useState(String(log?.minutes ?? ""));
  useEffect(() => {
    if (state?.ok) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const days = weekOf(today).dates.filter((d) => d <= today);
  if (log && !days.includes(log.log_date)) days.unshift(log.log_date);
  return (
    <form action={action} className="stack" style={{ gap: 10 }}>
      {log ? <input type="hidden" name="id" value={log.id} /> : null}
      <input type="hidden" name="name" value={picked.name} />
      <input type="hidden" name="class_type" value={type} />
      {picked.own ? <input type="hidden" name="save_own" value="1" /> : null}
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <h3 style={{ margin: 0 }}>{picked.name}</h3>
        {log ? null : (
          <button type="button" className="link small" onClick={onChange}>
            Change class
          </button>
        )}
      </div>
      <TypePicker value={type} onChange={setType} />
      <label className="field">
        <span>Minutes</span>
        <input className="ctl" name="minutes" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, ""))} placeholder="0" required />
      </label>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {QUICK.map((m) => (
          <button key={m} type="button" className={`mini${mins === String(m) ? " pink" : ""}`} onClick={() => setMins(String(m))}>
            {m}
          </button>
        ))}
      </div>
      <div className="grid2" style={{ gap: 10 }}>
        <label className="field">
          <span>How hard, 1 to 10</span>
          <select className="ctl" name="effort" defaultValue={log?.effort ?? ""}>
            <option value="">–</option>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Day</span>
          <select className="ctl" name="log_date" defaultValue={log?.log_date ?? today}>
            {days.map((d) => (
              <option key={d} value={d}>
                {d === today ? "Today" : dayOf(d)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        {type === "cardio" ? "Cardio classes count towards your weekly cardio minutes." : `Only cardio classes count towards your cardio minutes. ${COACH_NAME} sees them all.`}
      </p>
      <Submit label={log ? "Save changes" : "Save class"} />
      {state?.error ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

function OwnForm({ start, onNext }: { start: string; onNext: (p: Picked) => void }) {
  const [name, setName] = useState(start);
  const [type, setType] = useState<ClassType>(knownClassType(start) ?? "cardio");
  return (
    <form
      className="stack"
      style={{ gap: 10 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onNext({ name: name.trim().slice(0, 60), type, own: true });
      }}
    >
      <label className="field">
        <span>Class name</span>
        <input className="ctl" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Saturday bootcamp" required autoFocus />
      </label>
      <TypePicker value={type} onChange={setType} />
      <p className="muted small" style={{ margin: 0 }}>
        Saved to Your classes, so it&apos;s one tap next time.
      </p>
      <button className="btn primary block">Next</button>
    </form>
  );
}

type Mode = { step: "pick" } | { step: "own"; q: string } | { step: "log"; picked: Picked; log?: CardioLog };

export function ClassesCard({ today, logs, own }: { today: string; logs: CardioLog[]; own: OwnClass[] }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const close = () => setMode(null);
  const title = !mode ? "" : mode.step === "pick" ? "Which class?" : mode.step === "own" ? "Create your own" : mode.log ? "Fix this class" : "Log a class";

  return (
    <section className="card stack" style={{ gap: 10 }} data-tour="classes">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>Classes</h2>
        <span className="muted small">{logs.length ? `${logs.length} this week` : "Been to a gym class? Log it here."}</span>
      </div>
      {logs.length ? (
        <ul className="clist">
          {logs.map((l) => (
            <li key={l.id}>
              <b>
                {dayOf(l.log_date)} · {l.kind} · {l.minutes} min
              </b>
              <span className="muted small">
                {[l.class_type === "cardio" ? "Cardio, counts to your cardio" : classTypeLabel(l.class_type), l.effort ? `effort ${l.effort}/10` : null].filter(Boolean).join(" · ")}
              </span>
              <div className="row centry">
                <button
                  type="button"
                  className="link small"
                  onClick={() => setMode({ step: "log", picked: { name: l.kind, type: (l.class_type as ClassType) ?? "cardio", own: false }, log: l })}
                >
                  Edit
                </button>
                {sure === l.id ? (
                  <form action={deleteCardioLog} className="row" style={{ gap: 10 }}>
                    <input type="hidden" name="id" value={l.id} />
                    <button className="link small danger">Yes, remove it</button>
                    <button type="button" className="link small" onClick={() => setSure(null)}>
                      Keep it
                    </button>
                  </form>
                ) : (
                  <button type="button" className="link small" onClick={() => setSure(l.id)}>
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {done ? (
        <p className="alert ok small" role="status" style={{ margin: 0 }}>
          {done}
        </p>
      ) : null}
      <button type="button" className="btn primary" style={{ alignSelf: "flex-start" }} onClick={() => (setDone(null), setMode({ step: "pick" }))}>
        + Log a class
      </button>

      {mode ? (
        <Sheet title={title} onClose={close}>
          {mode.step === "pick" ? (
            <Picker own={own} onPick={(p) => setMode({ step: "log", picked: p })} onOwn={(q) => setMode({ step: "own", q })} />
          ) : mode.step === "own" ? (
            <OwnForm start={mode.q} onNext={(p) => setMode({ step: "log", picked: p })} />
          ) : (
            <LogForm
              key={mode.log?.id ?? mode.picked.name}
              picked={mode.picked}
              today={today}
              log={mode.log}
              onChange={() => setMode({ step: "pick" })}
              onDone={() => {
                setDone(mode.log ? "Updated." : `${mode.picked.name} logged. Nice one.`);
                close();
              }}
            />
          )}
        </Sheet>
      ) : null}
    </section>
  );
}
