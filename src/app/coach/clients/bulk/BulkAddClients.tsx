"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addClients, type BulkRow } from "@/app/actions/invite";
import { useBrand } from "@/components/BrandProvider";
import { BULK_MAX, parseClientList, type ListRow } from "@/lib/bulk-clients";
import { INVITE_DAYS } from "@/lib/invite-days";

const csvCell = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function BulkAddClients({ max, left }: { max: number; left: number | null }) {
  const { BRAND_NAME, COACH_NAME } = useBrand();
  const [text, setText] = useState("");
  const [list, setList] = useState<ListRow[] | null>(null);
  const [done, setDone] = useState<BulkRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [adding, start] = useTransition();

  const message = (name: string, link: string) =>
    `Hi ${name.split(" ")[0] || "there"}, I'm moving my coaching over to the ${BRAND_NAME} app. Tap this link to pick a password and fill in your details, then I'll get your plan set up: ${link}\n\nThe link works for ${INVITE_DAYS} days.\n\n${COACH_NAME}`;

  async function copy(what: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 2500);
    } catch {
      setCopied(null);
    }
  }

  async function addFile(f: File | undefined) {
    if (!f) return;
    if (!/\.(csv|txt|tsv)$/i.test(f.name)) return setError("Use a CSV file, or paste the list.");
    setError(null);
    const added = await f.text();
    setText((t) => `${t}\n${added}`.trim());
  }

  function check() {
    const rows = parseClientList(text);
    if (!rows.length) return setError("No email addresses found. Put one client per line: name, then email.");
    setError(null);
    setList(rows);
  }

  function add() {
    if (!list) return;
    setError(null);
    start(async () => {
      const res = await addClients(list.map((r) => ({ full_name: r.full_name.trim(), email: r.email })));
      if (res.error || !res.rows) return setError(res.error ?? "Couldn't add them. Please try again.");
      setDone(res.rows);
    });
  }

  if (done) {
    const ok = done.filter((r) => r.link);
    const all = ok.map((r) => `${r.full_name}: ${r.link}`).join("\n");
    const csv = ["Name,Email,Link", ...ok.map((r) => [r.full_name, r.email, r.link!].map(csvCell).join(","))].join("\n");
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <p className="alert ok" role="status" style={{ margin: 0 }}>
          {ok.length} of {done.length} added. Send each one their link. Links work once, for {INVITE_DAYS} days.
        </p>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn primary" disabled={!ok.length} onClick={() => copy("all", all)}>
            {copied === "all" ? "Copied" : "Copy all links"}
          </button>
          <a className="btn" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="client-links.csv">
            Download as CSV
          </a>
          <Link className="btn" href="/coach/clients">
            Done
          </Link>
        </div>
        <div className="card" style={{ display: "grid", gap: 0 }}>
          {done.map((r, i) => (
            <div key={`${r.email}-${i}`} className="imp-row">
              <div className="imp-read">
                <b>{r.full_name}</b>
                <span className="muted small">{r.email}</span>
              </div>
              <div className="imp-match">
                {r.link ? (
                  <>
                    <button type="button" className="btn small" onClick={() => copy(`m${i}`, message(r.full_name, r.link!))}>
                      {copied === `m${i}` ? "Copied" : "Copy message"}
                    </button>
                    <button type="button" className="linkbtn" onClick={() => copy(`l${i}`, r.link!)}>
                      {copied === `l${i}` ? "Copied" : "Copy link"}
                    </button>
                  </>
                ) : (
                  <span className="imp-miss">{r.error}</span>
                )}
                {r.id && r.error ? (
                  <Link className="linkbtn" href={`/coach/clients/${r.id}`}>
                    Open profile
                  </Link>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Lost a link? Open their profile and tap New invite link.
        </p>
      </div>
    );
  }

  if (list) {
    const dupes = list.some((r) => r.problem === "Already on this list");
    const bad = list.some((r) => r.full_name.trim().length < 2);
    const tooMany = list.length > max;
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <p className="muted small" style={{ margin: 0 }}>
          {list.length} {list.length === 1 ? "client" : "clients"} found. Check the names, then add them.
          {left != null ? ` You've ${left} places left.` : ""}
        </p>
        <div className="card" style={{ display: "grid", gap: 0 }}>
          {list.map((r, i) => (
            <div key={`${r.email}-${i}`} className="imp-row">
              <input aria-label="Name" value={r.full_name} maxLength={120} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, full_name: e.target.value, problem: x.problem === "Check the name" ? null : x.problem } : x)))} />
              <div className="imp-match">
                <span className="small" style={{ wordBreak: "break-all" }}>
                  {r.email}
                </span>
                {r.problem ? <span className="imp-warn small">{r.problem}</span> : null}
                <button type="button" className="linkbtn" onClick={() => setList(list.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        {tooMany ? (
          <p className="alert error" role="alert" style={{ margin: 0 }}>
            {max < BULK_MAX ? `You've ${max} places left, so take some off the list or get in touch to raise your limit.` : `Up to ${BULK_MAX} at a time. Take some off and add the rest after.`}
          </p>
        ) : null}
        {error ? (
          <p className="alert error" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        ) : null}
        <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn primary" disabled={adding || !list.length || dupes || bad || tooMany} onClick={add}>
            {adding ? "Adding..." : `Add ${list.length} ${list.length === 1 ? "client" : "clients"}`}
          </button>
          <button type="button" className="linkbtn" onClick={() => setList(null)}>
            Back
          </button>
          {dupes ? <span className="muted small">Remove the repeated emails first.</span> : null}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <p className="muted small" style={{ margin: 0 }}>
        One client per line: name, then email. A client list exported as CSV works too. Nothing is emailed: you get a link for each to send yourself.
      </p>
      <textarea aria-label="Client list" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Jo Bloggs, jo@example.com\nSam Taylor, sam@example.com"} />
      <label className="btn" style={{ justifySelf: "start" }}>
        Add a CSV file
        <input type="file" accept=".csv,.txt,.tsv" style={{ display: "none" }} onChange={(e) => void addFile(e.target.files?.[0])} />
      </label>
      <details className="card">
        <summary>Getting your list from another app</summary>
        <ul className="imp-tips">
          <li>
            <b>Kahunas, HubFit:</b> no client list export. Copy names and emails from your client list, or ask their support.
          </li>
          <li>
            <b>Trainerize, TrueCoach:</b> export your client list as CSV and add it here.
          </li>
          <li>
            <b>Everfit:</b> ask their support for your client list.
          </li>
          <li>Tell your clients you&apos;re moving before you send links, so the message isn&apos;t a surprise.</li>
        </ul>
      </details>
      {error ? (
        <p className="alert error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      <button type="button" className="btn primary" style={{ justifySelf: "start" }} disabled={!text.trim()} onClick={check}>
        Check the list
      </button>
    </div>
  );
}
