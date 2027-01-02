"use client";

import { useState, useTransition } from "react";
import { saveAthlete } from "@/app/actions/training";
import { applyTemplate } from "@/app/actions/templates";
import { WEEKDAYS } from "@/lib/cardio";
import { POSITIONS, SEASONS, SPORTS, athleteLine, cap, gymDayChoices, gymWeek, readAthlete, sportOn, templateName, type Athlete } from "@/lib/athlete";

export type SportTemplate = { id: string; name: string; why: string | null; cardio: boolean };

function Chips<T extends string | number>({ label, options, on, text, pick }: { label: string; options: readonly T[]; on: (v: T) => boolean; text: (v: T) => string; pick: (v: T) => void }) {
  return (
    <div className="stack" style={{ gap: 6 }} role="group" aria-label={label}>
      <b className="small">{label}</b>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {options.map((o) => (
          <button key={o} type="button" className={`mini${on(o) ? " done" : ""}`} aria-pressed={on(o)} onClick={() => pick(o)}>
            {text(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

const DAYS = [1, 2, 3, 4, 5, 6, 7];
const dayName = (d: number) => WEEKDAYS[d - 1];

/** Sport, position and season for one client, the template that fits, and the week it makes. */
export function AthleteSetup({ clientId, first, initial, templates, today, hasCurrent }: { clientId: string; first: string; initial: Athlete | null; templates: SportTemplate[]; today: string; hasCurrent: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [a, setA] = useState<Athlete>(initial ?? { sport: "Rugby", position: null, season: "off-season", since: today, match_day: null, club_days: [] });
  const [days, setDays] = useState(3);
  const [cardio, setCardio] = useState(true);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  // What would be saved: only the parts that fit this season.
  const fit = readAthlete(a)!;
  const dirty = JSON.stringify(fit) !== JSON.stringify(saved);
  const change = (patch: Partial<Athlete>) => {
    setA((cur) => ({ ...cur, ...patch }));
    setMsg(null);
  };
  const save = (next: Athlete | null) =>
    start(async () => {
      const r = await saveAthlete(clientId, next);
      if (r.error) return setMsg({ error: r.error });
      setSaved(next);
      setMsg({ ok: next ? "Saved." : "Turned off." });
    });

  const choices = gymDayChoices(fit);
  const n = choices.includes(days) ? days : choices[choices.length - 1];
  const name = templateName(fit, n);
  const t = name ? templates.find((x) => x.name === name) : undefined;
  const week = gymWeek(fit, n);
  const clash = week.filter((d) => fit.club_days.includes(d));
  const copy = () =>
    start(async () => {
      if (!t) return;
      if (dirty) {
        const r = await saveAthlete(clientId, fit);
        if (r.error) return setMsg({ error: r.error });
        setSaved(fit);
      }
      const f = new FormData();
      f.set("template_id", t.id);
      f.set("client_id", clientId);
      f.set("days", week.join(","));
      if (t.cardio && cardio) f.set("with_cardio", "on");
      const r = await applyTemplate(null, f);
      if (r?.error) setMsg({ error: r.error });
    });

  return (
    <details className="card ttools">
      <summary>
        <b>Athlete setup</b> <span className="muted small">{saved ? athleteLine(saved, today) : `For a client who plays a sport. Off for ${first}`}</span>
      </summary>
      <div className="ath-setup">
        <div className="stack" style={{ gap: 14 }}>
          <label className="field">
            <span>Sport</span>
            <select className="ctl" value={a.sport} onChange={(e) => change({ sport: e.target.value as Athlete["sport"], position: null })}>
              {SPORTS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {POSITIONS[a.sport] ? (
            <label className="field">
              <span>Position</span>
              <select className="ctl" value={a.position ?? ""} onChange={(e) => change({ position: e.target.value || null })}>
                <option value="">Pick a position</option>
                {POSITIONS[a.sport]!.map((p) => (
                  <option key={p} value={p}>
                    {cap(p)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <Chips label="Season" options={SEASONS} on={(s) => a.season === s} text={cap} pick={(s) => s !== a.season && change({ season: s, since: s === saved?.season ? saved.since : today })} />
          <label className="field">
            <span>
              {cap(a.season)} started <span className="hint">(counts the weeks)</span>
            </span>
            <input className="ctl" type="date" value={a.since ?? ""} onChange={(e) => change({ since: e.target.value || null })} />
          </label>
          {a.season === "in-season" ? <Chips label="Match day" options={DAYS} on={(d) => a.match_day === d} text={dayName} pick={(d) => change({ match_day: a.match_day === d ? null : d })} /> : null}
          {a.season !== "off-season" ? (
            <Chips
              label="Club training"
              options={DAYS.filter((d) => d !== fit.match_day)}
              on={(d) => a.club_days.includes(d)}
              text={dayName}
              pick={(d) => change({ club_days: a.club_days.includes(d) ? a.club_days.filter((x) => x !== d) : [...a.club_days, d] })}
            />
          ) : null}
          <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn primary" disabled={pending || !dirty} aria-busy={pending} onClick={() => save(fit)}>
              {pending ? "Saving…" : saved ? "Save setup" : `Set ${first} up as an athlete`}
            </button>
            {saved ? (
              <button type="button" className="linkbtn small muted" disabled={pending} onClick={() => save(null)}>
                Turn off
              </button>
            ) : null}
            {msg?.ok && !pending ? <span className="chip pink" role="status">{msg.ok}</span> : null}
          </div>
          {msg?.error ? <p className="alert error small" role="alert" style={{ margin: 0 }}>{msg.error}</p> : null}
        </div>

        <div className="stack ath-pick" style={{ gap: 12 }}>
          <span className="eyebrow">Suggested template</span>
          {choices.length > 1 ? <Chips label="Gym days a week" options={choices} on={(d) => d === n} text={String} pick={setDays} /> : null}
          {t ? (
            <>
              <div>
                <h2 style={{ margin: 0 }}>{t.name}</h2>
                {t.why ? <p className="small muted" style={{ margin: "4px 0 0" }}>{t.why}</p> : null}
              </div>
              <ul className="ath-week" aria-label="The week it makes">
                {DAYS.map((d) => {
                  const sport = sportOn(fit, d);
                  const bits = [sport === "Match" ? "Match" : null, week.includes(d) ? `Session ${week.indexOf(d) + 1}` : null, sport === "Club training" ? sport : null].filter(Boolean);
                  return bits.length ? (
                    <li key={d}>
                      <b>{dayName(d)}</b> {bits.join(", then ").replace("then Club", "then club")}
                    </li>
                  ) : null;
                })}
              </ul>
              {clash.length ? (
                <p className="warnline" style={{ margin: 0 }}>
                  Gym and club training fall together on {clash.map(dayName).join(" and ")}. Lift first with a few hours between, or move one.
                </p>
              ) : null}
              {t.cardio ? (
                <label className="check small">
                  <input type="checkbox" checked={cardio} onChange={(e) => setCardio(e.target.checked)} />
                  <span>Copy its conditioning too. This replaces {first}&apos;s cardio straight away.</span>
                </label>
              ) : null}
              <button type="button" className="btn" style={{ alignSelf: "flex-start" }} disabled={pending} aria-busy={pending} onClick={copy}>
                {pending ? "Working…" : "Copy as a draft"}
              </button>
              <span className="muted small">{hasCurrent ? `${first}'s current programme stays until you make this one live.` : `${first} won't see it until you make it live.`}</span>
            </>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              {name ? `No template called "${name}" in your Library. Pick another under Duplicate and templates.` : "Pick a position to see one."}
            </p>
          )}
        </div>
      </div>
    </details>
  );
}
