import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { loadPaymentRows } from "@/lib/payments-server";
import {
  CURRENCIES,
  describePackage,
  stateChip,
  type Package,
} from "@/lib/payments";
import { savePackage } from "@/app/actions/payments";
import { SaveButton } from "@/components/SaveButton";
import { getBrand } from "@/lib/brand-server";
import { stripeKeyReady } from "@/lib/stripe";
import { loadCoachBilling } from "@/lib/coach-billing-server";
import {
  connectReady,
  loadCoachStripe,
  platformFeePercent,
  type CoachStripe,
} from "@/lib/stripe-connect";
import { disconnectStripe, refreshStripeConnect } from "@/app/actions/payments";

const ERR: Record<string, string> = {
  package: "Give the package a name and a monthly price (at least 1.00).",
  upfront: "Add the upfront price, or set upfront to None.",
  save: "That didn't save. Try again.",
};

const CONNECT_MSG: Record<string, { text: string; bad?: boolean }> = {
  done: { text: "Stripe connected." },
  off: {
    text: "Stripe disconnected. Card clients are now set to not managed in the app.",
  },
  cancelled: {
    text: "Stripe wasn't connected. Try again when you're ready.",
    bad: true,
  },
  expired: {
    text: "That took a little too long. Please tap Connect Stripe again.",
    bad: true,
  },
  taken: {
    text: "That Stripe account is already connected to another business here.",
    bad: true,
  },
  setup: {
    text: "Connecting Stripe isn't switched on yet. Please contact support.",
    bad: true,
  },
  save: {
    text: "Stripe connected, but it didn't save here. Please try again.",
    bad: true,
  },
  error: {
    text: "Something went wrong connecting Stripe. Please try again.",
    bad: true,
  },
};

/** A coach's own Stripe account: connect it, finish setting it up, or see where payments go. */
function StripeConnectCard({
  cs,
  fee,
}: {
  cs: CoachStripe | null;
  fee: number;
}) {
  if (!cs)
    return (
      <div className="card no-play">
        <h2>Connect your Stripe account</h2>
        <p style={{ margin: "0 0 10px" }}>
          Clients pay you straight into your own Stripe account. Sign in to the
          one you have, or make one in a few minutes.
        </p>
        <ul
          className="small muted"
          style={{ margin: "0 0 12px", paddingLeft: 18 }}
        >
          <li>
            Stripe&apos;s card fees come out of each payment, as they do now.
          </li>
          {fee ? (
            <li>A {fee}% platform fee is taken from each client payment.</li>
          ) : (
            <li>No platform fee on your client payments.</li>
          )}
          <li>
            Clients already paying you through Stripe can stay as they are. Set
            them to &quot;not managed in the app&quot; and they&apos;re never
            paused.
          </li>
        </ul>
        <a className="btn primary" href="/coach/payments/connect">
          Connect Stripe
        </a>
      </div>
    );
  if (!cs.charges_enabled)
    return (
      <div className="card no-play">
        <h2>Finish setting up Stripe</h2>
        <p style={{ margin: "0 0 10px" }}>
          {cs.business_name ? `${cs.business_name} is` : "Your account is"}{" "}
          connected, but Stripe needs a few more details before it can take
          cards. Finish them in your Stripe dashboard, then check again.
        </p>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <a
            className="btn"
            href="https://dashboard.stripe.com/"
            target="_blank"
            rel="noreferrer"
          >
            Open Stripe
          </a>
          <form action={refreshStripeConnect}>
            <button className="btn primary">Check again</button>
          </form>
        </div>
      </div>
    );
  return null;
}

/** Where payments go, and how to disconnect, under everything else. */
function StripeConnected({ cs }: { cs: CoachStripe }) {
  return (
    <details className="card fold no-play">
      <summary>
        <h2>Your Stripe account</h2>
        <span className="sum">{cs.business_name ?? "connected"}</span>
      </summary>
      <div className="fold-body stack" style={{ gap: 10 }}>
        <p className="small" style={{ margin: 0 }}>
          Client payments go straight to this account. Refunds, receipts and
          payouts are in your Stripe dashboard.
        </p>
        <form action={disconnectStripe} className="stack" style={{ gap: 8 }}>
          <label className="row small" style={{ gap: 8 }}>
            <input type="checkbox" name="sure" value="yes" required /> I
            understand card clients will be set to not managed in the app.
            Subscriptions already running carry on in my Stripe.
          </label>
          <button className="btn">Disconnect Stripe</button>
        </form>
      </div>
    </details>
  );
}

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
          <input
            className="ctl"
            name="name"
            defaultValue={p?.name ?? ""}
            placeholder="Lifestyle"
            maxLength={60}
            required
          />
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
          <input
            className="ctl"
            name="monthly"
            inputMode="decimal"
            defaultValue={p ? (p.monthly_amount / 100).toString() : ""}
            placeholder="150"
            required
          />
        </label>
        <label className="field">
          Pay upfront option
          <select
            className="ctl"
            name="upfront_months"
            defaultValue={p?.upfront_months ?? ""}
          >
            <option value="">None</option>
            <option value="3">3 months</option>
            <option value="6">6 months</option>
            <option value="12">12 months</option>
          </select>
        </label>
        <label className="field">
          Upfront price{" "}
          <span className="hint">
            the whole amount, e.g. 405 for 3 months at 10% off 150
          </span>
          <input
            className="ctl"
            name="upfront"
            inputMode="decimal"
            defaultValue={
              p?.upfront_amount ? (p.upfront_amount / 100).toString() : ""
            }
            placeholder="405"
          />
        </label>
        <label className="field">
          Offer to new clients
          <select
            className="ctl"
            name="active"
            defaultValue={p && !p.active ? "off" : "on"}
          >
            <option value="on">Yes</option>
            <option value="off">No, hide it</option>
          </select>
        </label>
      </div>
      <label className="field">
        What&apos;s included{" "}
        <span className="hint">
          optional, shown to the client when they pay
        </span>
        <textarea
          className="ctl"
          name="description"
          defaultValue={p?.description ?? ""}
          maxLength={500}
        />
      </label>
      <SaveButton label={p ? "Save package" : "Add package"} />
    </form>
  );
}

/** The coach's packages, and every coached client's payment state (0068). */
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connect?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, profile } = await requireCoach();
  // The owner's business uses the platform's own Stripe account; every other business connects its own (0089).
  const billing = await loadCoachBilling(profile.coach_id);
  const owner = !billing || billing.is_owner;
  const cs = owner ? null : await loadCoachStripe(profile.coach_id);
  const on = owner || !!cs?.charges_enabled;
  const msg = sp.connect ? CONNECT_MSG[sp.connect] : undefined;
  const note = msg ? (
    <p className={`alert small${msg.bad ? " error" : ""}`}>{msg.text}</p>
  ) : null;
  if (!on)
    return (
      <>
        <span className="eyebrow">Payments</span>
        <h1>
          Payments<span>{cs ? "almost there" : "connect Stripe"}</span>
        </h1>
        {note}
        {connectReady() ? (
          <StripeConnectCard cs={cs} fee={platformFeePercent()} />
        ) : (
          <div className="card">
            <p style={{ margin: 0 }}>
              Card payments in the app are on the way. You&apos;ll connect your
              own Stripe account, so clients pay you directly.
            </p>
            <p className="muted small" style={{ margin: "8px 0 0" }}>
              For now, keep taking payments your usual way. Clients aren&apos;t
              asked to pay in the app.
            </p>
          </div>
        )}
      </>
    );
  const today = await coachToday(profile.time_zone);
  const { ready, rows, packages } = await loadPaymentRows(supabase, today);
  const inApp = rows.filter((r) => r.state.state !== "none");
  const attention = inApp.filter(
    (r) => r.state.state === "failing" || r.state.state === "blocked",
  );
  const order = { blocked: 0, failing: 1, due: 2, ok: 3, none: 4 } as const;
  const sorted = [...rows].sort(
    (a, b) =>
      order[a.state.state] - order[b.state.state] ||
      (a.full_name ?? "").localeCompare(b.full_name ?? ""),
  );
  return (
    <>
      <span className="eyebrow">Payments</span>
      <h1>
        Packages
        <span>
          {attention.length
            ? `${attention.length} to look at`
            : `${inApp.length} paying in the app`}
        </span>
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
          Card payments need STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in
          Vercel. You can set up packages now; clients can pay once they&apos;re
          added.
        </p>
      ) : null}
      {sp.error && ERR[sp.error] ? (
        <p className="alert error small">{ERR[sp.error]}</p>
      ) : null}
      {note}

      {ready ? (
        <div className="card">
          <h2>Clients</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Set each client&apos;s package on their Overview. Anyone not set up
            is never paused. A failed payment gets 7 days before the plan
            pauses.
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
                      {r.billing?.method === "bank"
                        ? " · bank transfer"
                        : r.sub?.choice === "upfront"
                          ? ` · ${r.pkg.upfront_months} months upfront`
                          : ""}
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
          {!rows.length ? (
            <p className="muted small">No coached clients yet.</p>
          ) : null}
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
                  Changing a price only affects people who start paying after
                  the change. Anyone already paying keeps their price.
                </p>
              </div>
            </details>
          ))}
          <details className="card fold" open={!packages.length}>
            <summary>
              <h2>Add a package</h2>
              <span className="sum">
                {packages.length ? `${packages.length} so far` : "none yet"}
              </span>
            </summary>
            <div className="fold-body">
              <PackageForm />
            </div>
          </details>
          <p className="muted small" style={{ margin: 0 }}>
            Refunds and receipts are in your Stripe dashboard. Promotion codes
            are off for coaching, so the upfront price is the only discount.
          </p>
        </>
      ) : null}
      {cs ? <StripeConnected cs={cs} /> : null}
    </>
  );
}
