import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { loadPaymentRows } from "@/lib/payments-server";
import { CURRENCIES, describePackage, stateChip, type Package } from "@/lib/payments";
import { savePackage } from "@/app/actions/payments";
import { SaveButton } from "@/components/SaveButton";
import { CURRENCY } from "@/lib/brand";
import { stripeKeyReady } from "@/lib/stripe";

const ERR: Record<string, string> = {
  package: "Give the package a name and a monthly price (at least 1.00).",
  fixed: "A fixed-term package needs a name, price, weeks (1 to 52), start date and a join link.",
  slug: "That join link is already used by another package.",
  sql: "Run SQL 0077_fixed_term_packages.sql first, then add fixed-term packages.",
  upfront: "Add the upfront price, or set upfront to None.",
  save: "That didn't save. Try again.",
};

const TONE = { ok: "pink", warn: "warn", bad: "warn", dim: "" } as const;

function PackageForm({ p }: { p?: Package }) {
  const cur = p?.currency ?? CURRENCY;
  return (
    <form action={savePackage} className="stack" style={{ gap: 10 }}>
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <div className="grid2">
        <label className="field">
          Name
          <input className="ctl" name="name" defaultValue={p?.name ?? ""} placeholder="Lifestyle" maxLength={60} required />
        </label>
        <label className="field">
          Currency
          <select className="ctl" name="currency" defaultValue={cur}>
            {CURRENCIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Monthly price
          <input className="ctl" name="monthly" inputMode="decimal" defaultValue={p?.monthly_amount ? (p.monthly_amount / 100).toString() : ""} placeholder="150" required />
        </label>
        <label className="field">
          Pay upfront option
          <select className="ctl" name="upfront_months" defaultValue={p?.upfront_months ?? ""}>
            <option value="">None</option>
            <option value="3">3 months</option>
            <option value="6">6 months</option>
            <option value="12">12 months</option>
          </select>
        </label>
        <label className="field">
          Upfront price <span className="hint">the whole amount, e.g. 405 for 3 months at 10% off 150</span>
          <input className="ctl" name="upfront" inputMode="decimal" defaultValue={p?.upfront_amount ? (p.upfront_amount / 100).toString() : ""} placeholder="405" />
        </label>
        <label className="field">
          Offer to new clients
          <select className="ctl" name="active" defaultValue={p && !p.active ? "off" : "on"}>
            <option value="on">Yes</option>
            <option value="off">No, hide it</option>
          </select>
        </label>
      </div>
      <label className="field">
        What&apos;s included <span className="hint">optional, shown to the client when they pay</span>
        <textarea className="ctl" name="description" defaultValue={p?.description ?? ""} maxLength={500} />
      </label>
      <SaveButton label={p ? "Save package" : "Add package"} />
    </form>
  );
}

/** A fixed-term package (0077): one payment, a set number of weeks, a start date, spots and its own join page. */
function FixedPackageForm({ p }: { p?: Package }) {
  const cur = p?.currency ?? CURRENCY;
  return (
    <form action={savePackage} className="stack" style={{ gap: 10 }}>
      <input type="hidden" name="kind" value="fixed" />
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <div className="grid2">
        <label className="field">
          Name
          <input className="ctl" name="name" defaultValue={p?.name ?? ""} placeholder="New Year 10-week shred" maxLength={60} required />
        </label>
        <label className="field">
          Currency
          <select className="ctl" name="currency" defaultValue={cur}>
            {CURRENCIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Price <span className="hint">one payment</span>
          <input className="ctl" name="fixed" inputMode="decimal" defaultValue={p?.fixed_amount ? (p.fixed_amount / 100).toString() : ""} placeholder="249" required />
        </label>
        <label className="field">
          Weeks
          <input className="ctl" name="weeks" inputMode="numeric" defaultValue={p?.weeks ?? ""} placeholder="10" required />
        </label>
        <label className="field">
          Starts
          <input className="ctl" type="date" name="starts_on" defaultValue={p?.starts_on ?? ""} required />
        </label>
        <label className="field">
          Spots <span className="hint">blank for no limit</span>
          <input className="ctl" name="spots" inputMode="numeric" defaultValue={p?.spots ?? ""} placeholder="10" />
        </label>
        <label className="field">
          Doors open
          <input className="ctl" type="date" name="opens_on" defaultValue={p?.opens_on ?? ""} />
        </label>
        <label className="field">
          Doors close
          <input className="ctl" type="date" name="closes_on" defaultValue={p?.closes_on ?? ""} />
        </label>
        <label className="field">
          Join link <span className="hint">letters, numbers and dashes</span>
          <input className="ctl" name="slug" defaultValue={p?.slug ?? ""} placeholder="shred" maxLength={40} pattern="[a-z0-9][a-z0-9-]{1,39}" required />
        </label>
        <label className="field">
          Carry-on offer from week <span className="hint">blank for none</span>
          <input className="ctl" name="carry_on_week" inputMode="numeric" defaultValue={p?.carry_on_week ?? ""} placeholder="8" />
        </label>
        <label className="field">
          Prize photo tick on the join page
          <select className="ctl" name="prize_consent" defaultValue={p?.prize_consent ? "on" : "off"}>
            <option value="on">Yes</option>
            <option value="off">No</option>
          </select>
        </label>
        <label className="field">
          Open for sign-ups
          <select className="ctl" name="active" defaultValue={p && !p.active ? "off" : "on"}>
            <option value="on">Yes</option>
            <option value="off">No, hide it</option>
          </select>
        </label>
      </div>
      <label className="field">
        What&apos;s included <span className="hint">optional, shown on the join page</span>
        <textarea className="ctl" name="description" defaultValue={p?.description ?? ""} maxLength={500} />
      </label>
      <SaveButton label={p ? "Save package" : "Add package"} />
      {p?.slug ? (
        <span className="muted small">
          Join page: <a href={`/offer/${p.slug}`} target="_blank" rel="noreferrer">{`${siteHost()}/offer/${p.slug}`}</a>
          {p.slug === "shred" ? <> (also {siteHost()}/shred)</> : null}
        </span>
      ) : null}
    </form>
  );
}

const siteHost = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "") || "your site";

/** The coach's packages, and every coached client's payment state (0068). */
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireCoach();
  const today = await coachToday(profile.time_zone);
  const { ready, rows, packages } = await loadPaymentRows(supabase, today);
  const inApp = rows.filter((r) => r.state.state !== "none");
  const attention = inApp.filter((r) => r.state.state === "failing" || r.state.state === "blocked");
  const order = { blocked: 0, failing: 1, due: 2, ok: 3, none: 4 } as const;
  const sorted = [...rows].sort((a, b) => order[a.state.state] - order[b.state.state] || (a.full_name ?? "").localeCompare(b.full_name ?? ""));
  return (
    <>
      <span className="eyebrow">Payments</span>
      <h1>
        Packages
        <span>{attention.length ? `${attention.length} to look at` : `${inApp.length} paying in the app`}</span>
      </h1>
      {!ready ? (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>
            Run SQL 0068_coaching_payments.sql to switch payments on.
          </p>
        </div>
      ) : null}
      {ready && !stripeKeyReady() ? (
        <p className="alert small">
          Card payments need STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in Vercel. You can set up packages now; clients can pay once they&apos;re added.
        </p>
      ) : null}
      {sp.error && ERR[sp.error] ? <p className="alert error small">{ERR[sp.error]}</p> : null}

      {ready ? (
        <div className="card">
          <h2>Clients</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Set each client&apos;s package on their Overview. Anyone not set up is never paused. A failed payment gets 7 days before the plan pauses.
          </p>
          {sorted.map((r) => {
            const chip = stateChip(r.state, today);
            return (
              <Link
                key={r.id}
                href={`/coach/clients/${r.id}#ov-pay`}
                className="row"
                style={{
                  justifyContent: "space-between",
                  textDecoration: "none",
                  color: "var(--fg)",
                  padding: "8px 0",
                  borderTop: "1px solid var(--line)",
                }}
              >
                <span>
                  <b>{r.full_name || "No name yet"}</b>
                  {r.pkg ? (
                    <span className="muted small">
                      {" "}
                      · {r.pkg.name}
                      {r.billing?.method === "bank" ? " · bank transfer" : r.sub?.choice === "upfront" ? ` · ${r.pkg.upfront_months} months upfront` : ""}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`chip ${TONE[chip.tone]}`}
                  style={
                    chip.tone === "bad"
                      ? {
                          color: "var(--danger, #ff5c5c)",
                          borderColor: "rgba(255,92,92,.5)",
                        }
                      : undefined
                  }
                >
                  {chip.text}
                </span>
              </Link>
            );
          })}
          {!rows.length ? <p className="muted small">No coached clients yet.</p> : null}
        </div>
      ) : null}

      {ready ? (
        <>
          {packages.map((p) => (
            <details key={p.id} className="card fold">
              <summary>
                <h2>{p.name}</h2>
                <span className="sum">
                  {describePackage(p)}
                  {p.active ? "" : " · hidden"}
                </span>
              </summary>
              <div className="fold-body">
                {p.kind === "fixed" ? <FixedPackageForm p={p} /> : <PackageForm p={p} />}
                <p className="muted small" style={{ margin: 0 }}>
                  Changing a price only affects people who start paying after the change. Anyone already paying keeps their price.
                </p>
              </div>
            </details>
          ))}
          <details className="card fold" open={!packages.length}>
            <summary>
              <h2>Add a package</h2>
              <span className="sum">{packages.length ? `${packages.length} so far` : "none yet"}</span>
            </summary>
            <div className="fold-body">
              <PackageForm />
            </div>
          </details>
          <details className="card fold">
            <summary>
              <h2>Add a fixed-term package</h2>
              <span className="sum">one payment, set weeks and spots, e.g. a 10-week shred</span>
            </summary>
            <div className="fold-body">
              <FixedPackageForm />
            </div>
          </details>
          <p className="muted small" style={{ margin: 0 }}>
            Refunds and receipts are in your Stripe dashboard. Promotion codes are off for coaching, so the upfront price is the only discount.
          </p>
        </>
      ) : null}
    </>
  );
}
