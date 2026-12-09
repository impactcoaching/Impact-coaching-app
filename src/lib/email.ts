import type { Brand } from "@/lib/brand";
import { getBrand } from "@/lib/brand-server";

// Sending email through Resend (https://resend.com). Free up to 3,000 emails a month, 100 a day: plenty for 50 clients.
// Needs RESEND_API_KEY in Vercel, and impactcoachingapp.com verified in Resend (a few DNS records). Without the key
// nothing is sent and nothing breaks. Server only.

export const emailReady = () => !!process.env.RESEND_API_KEY;

/** Sends as the coach whose web address this request came in on, unless a brand is passed (e.g. from a cron job). */
export async function sendEmail(to: string, subject: string, text: string, brand?: Brand): Promise<{ ok: boolean; why?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, why: "RESEND_API_KEY not set" };
  const b = brand ?? (await getBrand());
  const { BRAND_NAME, COACH_NAME, CONTACT_EMAIL } = b;
  const from = process.env.EMAIL_FROM || `${COACH_NAME} at ${BRAND_NAME} <${CONTACT_EMAIL}>`;
  const replyTo = process.env.EMAIL_REPLY_TO || CONTACT_EMAIL;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text,
      html: html(text, b),
      reply_to: replyTo,
    }),
  });
  if (res.ok) return { ok: true };
  return { ok: false, why: `Resend ${res.status}: ${(await res.text()).slice(0, 200)}` };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain, on-brand HTML from the text version: paragraphs, and links made clickable. */
function html(text: string, { ACCENT, BRAND_NAME }: Brand) {
  const paras = text
    .split(/\n{2,}/)
    .map((p) => esc(p).replace(/(https:\/\/\S+)/g, `<a href="$1" style="color:${ACCENT};font-weight:700">$1</a>`).replace(/\n/g, "<br>"))
    .map((p) => `<p style="margin:0 0 16px">${p}</p>`)
    .join("");
  return `<div style="background:#0b0b0d;padding:28px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;background:#16161a;border-radius:16px;padding:24px;color:#f4f4f5;font-size:16px;line-height:1.5"><div style="font-weight:900;font-style:italic;letter-spacing:.04em;color:${ACCENT};margin-bottom:16px">${esc(BRAND_NAME.toUpperCase())}</div>${paras}</div></div>`;
}
