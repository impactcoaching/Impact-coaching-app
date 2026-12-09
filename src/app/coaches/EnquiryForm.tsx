import Link from "next/link";
import { CLIENT_BANDS } from "@/lib/coach-offer";
import { sendCoachEnquiry } from "@/app/actions/coach-enquiry";
import { EnquiryButton } from "./EnquiryButton";

export function EnquiryForm({ sent, err }: { sent: boolean; err?: string }) {
  if (sent)
    return (
      <p className="alert ok" style={{ margin: 0 }}>
        Thanks, that&apos;s with me. I&apos;ll email you within 2 working days to find a time that suits.
      </p>
    );
  return (
    <>
      {err ? (
        <p className="alert error small" style={{ margin: 0 }}>
          {err}
        </p>
      ) : null}
      <form action={sendCoachEnquiry} className="cw-form">
        <label className="field">
          Your name
          <input className="ctl" name="name" autoComplete="name" maxLength={80} required />
        </label>
        <label className="field">
          Email
          <input className="ctl" name="email" type="email" autoComplete="email" maxLength={160} required />
        </label>
        <label className="field">
          Instagram <span className="hint">optional</span>
          <input className="ctl" name="instagram" maxLength={60} placeholder="@yourcoaching" autoCapitalize="none" />
        </label>
        <label className="field">
          How many clients do you coach?
          <select className="ctl" name="clients" required defaultValue="">
            <option value="" disabled>
              Pick one
            </option>
            {CLIENT_BANDS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="field cw-wide">
          What do you use now? <span className="hint">optional</span>
          <input className="ctl" name="current" maxLength={120} placeholder="An app, spreadsheets, WhatsApp..." />
        </label>
        <label className="field cw-wide">
          Anything else? <span className="hint">optional</span>
          <textarea className="ctl" name="note" maxLength={1000} rows={3} placeholder="How many are competing, which federations, what bugs you most" />
        </label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
        <div className="cw-wide">
          <EnquiryButton />
        </div>
        <p className="small muted cw-wide" style={{ margin: 0 }}>
          I&apos;ll only use your details to talk to you about the app. See the <Link href="/privacy">privacy policy</Link>.
        </p>
      </form>
    </>
  );
}
