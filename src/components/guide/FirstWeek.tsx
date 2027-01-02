"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { guideHref, type Job } from "@/lib/new-client-guide";

// Hiding the card, and ticking the home screen job, are remembered on this phone.
// Everything else ticks itself from what they've logged.
const read = (k: string) => {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
};
const save = (k: string) => {
  try {
    localStorage.setItem(k, "1");
  } catch {
    /* Private browsing: it just won't be remembered. */
  }
};
const installKey = (id: string) => `ic-guide-installed-${id}`;
const hideKey = (id: string) => `ic-guide-hidden-${id}`;
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

function useJobs(jobs: Job[], clientId: string, readOnly: boolean) {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    // The coach looking at a client's app is on their own phone, so it says nothing about the client's.
    if (!readOnly) setInstalled(read(installKey(clientId)) || standalone());
  }, [clientId, readOnly]);
  const list = jobs.map((j) => (j.key === "install" ? { ...j, done: j.done || installed } : j));
  return {
    list,
    done: list.filter((j) => j.done).length,
    tickInstall: () => {
      save(installKey(clientId));
      setInstalled(true);
    },
  };
}

function Bar({ done, of }: { done: number; of: number }) {
  return (
    <div className="steps" aria-hidden="true">
      <i className="on" style={{ flex: `0 0 ${of ? (done / of) * 100 : 0}%` }} />
    </div>
  );
}

/** Home: "New here? Start with this", for the first couple of weeks. */
export function NewHereCard({ jobs, clientId, readOnly }: { jobs: Job[]; clientId: string; readOnly: boolean }) {
  const { list, done } = useJobs(jobs, clientId, readOnly);
  const [show, setShow] = useState(false);
  useEffect(() => setShow(readOnly || !read(hideKey(clientId))), [clientId, readOnly]);
  if (!show) return null;
  const all = done === list.length;
  const hide = () => {
    save(hideKey(clientId));
    setShow(false);
  };
  return (
    <div className="card guide-hot">
      <h2>{all ? "First week sorted" : "New here? Start with this"}</h2>
      <p>
        {all
          ? "Nice work, that's the basics done. The guide stays in Help if you need it again."
          : done
            ? `${done} of ${list.length} done. Nice work.`
            : `${list.length} small jobs for your first week. Leave the rest of the app for now.`}
      </p>
      {all ? null : (
        <>
          <Bar done={done} of={list.length} />
          <Link href={guideHref("first-week")} className="btn primary block">
            {done ? "Carry on" : "Show me my first week"}
          </Link>
        </>
      )}
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Link href={guideHref()} className="small">
          See the full guide
        </Link>
        {readOnly ? null : (
          <button type="button" className="link small" onClick={hide}>
            Hide this
          </button>
        )}
      </div>
    </div>
  );
}

/** The first-week list. Each job links to where it's done. */
export function FirstWeekJobs({ jobs, clientId, readOnly }: { jobs: Job[]; clientId: string; readOnly: boolean }) {
  const { list, done, tickInstall } = useJobs(jobs, clientId, readOnly);
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>To do</h2>
        <span className="muted small">
          {done} of {list.length} done
        </span>
      </div>
      <Bar done={done} of={list.length} />
      <ul className="guide-jobs">
        {list.map((j) => (
          <li key={j.key}>
            <span className={`guide-box${j.done ? " on" : ""}`} aria-hidden="true">
              ✓
            </span>
            <div>
              <Link href={j.href}>
                {j.title}
                <span className="sr-only">{j.done ? " (done)" : ""}</span>
              </Link>
              <span className="muted small">{j.hint}</span>
              {j.key === "install" && !j.done && !readOnly ? (
                <button type="button" className="mini" onClick={tickInstall}>
                  I&apos;ve done this
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">These tick themselves off as you go.</p>
    </div>
  );
}
