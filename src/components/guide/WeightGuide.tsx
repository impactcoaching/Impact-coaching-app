"use client";

import { useCallback, useState } from "react";
import { Sheet } from "@/components/home/Sheet";

const CHECKS = [
  { said: "I got 12 and had plenty left", title: "Too light. Go up.", body: "Move up to the next weight for your next set. Keep going up, set by set, until 8 to 12 reps feels like you could only do 2 more." },
  { said: "I got 8 to 12, with about 2 left", title: "That's your weight.", body: "Log it and use it for the rest of your sets. Next time, try to beat it by a rep or two." },
  { said: "I got 8 to 12, but had nothing left", title: "Slightly too heavy.", body: "Good effort, but the plan was 2 left in the tank. Drop to the next weight down for your next set." },
  { said: "I couldn't get to 8", title: "Too heavy today.", body: "Take about 10% off, or go to the next weight down. No harm done. That's how you find it." },
  { said: "My form went", title: "Go lighter.", body: "Only clean reps count. Drop the weight until every rep looks the same." },
];

/** Tap how the set went, get what to do next. */
export function SetCheck({ videos }: { videos: boolean }) {
  const [pick, setPick] = useState<number | null>(null);
  const c = pick === null ? null : CHECKS[pick];
  return (
    <div className="card">
      <h2>How did your set go?</h2>
      <p className="muted small">Example: 8 to 12 reps, stopping with 2 left (2 RIR)</p>
      <div className="guide-opts">
        {CHECKS.map((x, i) => (
          <button key={x.said} type="button" aria-pressed={pick === i} onClick={() => setPick(i)}>
            {x.said}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {c ? (
          <div className="guide-ans">
            <b>{c.title}</b>
            <p>
              {c.body}
              {pick === 4 && videos ? " Not sure? Film a set and send it to me." : ""}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** "What weight should I use?" The coach gives the reps and effort; the client finds the weight. */
export function WeightGuide({ videos }: { videos: boolean }) {
  return (
    <>
      <div className="card guide-hot">
        <p>
          <b>I give you the reps and how hard it should feel. You pick the weight that gets you there.</b>
        </p>
        <p>I don&apos;t set a number because I can&apos;t feel the set, and machines differ from gym to gym. The right weight is the one that matches the reps and effort on the day.</p>
      </div>
      <div className="card">
        <h2>Find it in your first session</h2>
        <ol>
          <li>Start with a weight you know is easy. Do your lighter build-up sets first (W1 and W2, if they&apos;re there).</li>
          <li>Pick something you think you could lift for your target reps.</li>
          <li>Do the set, stop where the plan says, then use the checker below.</li>
        </ol>
        <p className="muted small">Your first week is for finding your weights. Nobody gets them all right first time.</p>
      </div>
      <SetCheck videos={videos} />
      <div className="card">
        <h2>When to go up</h2>
        <p>
          When you hit the top of the reps on <b>every set</b>, with the right effort, go up next time.
        </p>
        <dl className="guide-rows">
          <div>
            <dt>Dumbbells</dt>
            <dd>Next pair up</dd>
          </div>
          <div>
            <dt>Upper body bar or cable</dt>
            <dd>2.5 kg or less</dd>
          </div>
          <div>
            <dt>Legs and glutes</dt>
            <dd>2.5 to 5 kg</dd>
          </div>
        </dl>
        <p>Your reps will drop a bit when you go up. That&apos;s normal. Build them back up and go again.</p>
      </div>
      <div className="card">
        <h2>What to type in</h2>
        <ul>
          <li>
            <b>Dumbbells:</b> the weight of one dumbbell, not the pair.
          </li>
          <li>
            <b>Barbell:</b> the plates plus the bar. Most full-size bars are 20 kg.
          </li>
          <li>
            <b>Machines:</b> the number on the stack, or the plates you add.
          </li>
          <li>
            <b>Bodyweight:</b> leave the weight empty and log your reps.
          </li>
        </ul>
      </div>
      <div className="card">
        <h2>See a weight in a pink box?</h2>
        <p>That one&apos;s been worked out for you, so use that number. If you can&apos;t get the reps, log what you did.</p>
      </div>
      <p className="muted small">Sharp pain is different from hard work. If something hurts, stop that exercise and let me know.</p>
    </>
  );
}

/** In a workout, on an exercise they haven't logged before. Opens over the workout, so they don't lose their place. */
export function WeightHelp({ videos }: { videos: boolean }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="mini pink" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>
        What weight should I use?
      </button>
      {open ? (
        <Sheet title="What weight should I use?" onClose={close}>
          <div className="guide">
            <WeightGuide videos={videos} />
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
