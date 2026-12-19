import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { loadPaymentRows } from "@/lib/payments-server";
import { CURRENCIES, describePackage, stateChip, type Package } from "@/lib/payments";
import { savePackage } from "@/app/actions/payments";
import { SaveButton } from "@/components/SaveButton";
import { getBrand } from "@/lib/brand-server";
import { stripeKeyReady } from "@/lib/stripe";
import { cardPaymentsOn } from "@/lib/coach-billing-server";

const ERR: Record<string, string> = {
  package: "Give the package a name and a monthly price (at least 1.00).",
  upfront: "Add the upfront price, or set upfront to None.",
  save: "That didn't save. Try again.",
};

const TONE = { ok: "pink", warn: "warn", bad: "warn", dim: "" } as const;

async function PackageForm({ p }: { p?: Package }) {
  const { CURRENCY } = await getBrand();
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
          <input className="ctl" name="monthly" inputMode="decimal" defaultValue={p ? (p.monthly_amount / 100).toString() : ""} placeholder="150" required />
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

/** The coach's packages, and every coached client's payment state (0068). */
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireCoach();
  if (!(await cardPaymentsOn(profile.coach_id)))
    return (
      <>
        <span className="eyebrow">Payments</span>
        <h1>
          Payments<span>coming soon</span>
        </h1>
        <div className="card">
          <p style={{ margin: 0 }}>Card payments in the app are on the way. Each coach will connect their own Stripe account, so clients pay you directly.</p>
          <p className="muted small" style={{ margin: "8px 0 0" }}>
            For now, keep taking payments your usual way. Clients aren&apos;t asked to pay in the app.
          </p>
        </div>
      </>
    );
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
                <PackageForm p={p} />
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
          <p className="muted small" style={{ margin: 0 }}>
            Refunds and receipts are in your Stripe dashboard. Promotion codes are off for coaching, so the upfront price is the only discount.
          </p>
        </>
      ) : null}
    </>
  );
}
