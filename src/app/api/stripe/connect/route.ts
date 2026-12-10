// Stripe sends a coach back here after they've allowed the connection (or said no). The signed state says which
// business it's for and which address to send them back to (lib/stripe-connect.ts).
import { NextResponse } from "next/server";
import { finishConnect, readState } from "@/lib/stripe-connect";
import { siteUrl } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const st = readState(url.searchParams.get("state"));
  const home = st?.origin ?? siteUrl().replace(/\/$/, "");
  const back = (q: string) =>
    NextResponse.redirect(`${home}/coach/payments?connect=${q}`, 303);
  if (!st) return back("expired");
  if (url.searchParams.get("error")) return back("cancelled");
  const code = url.searchParams.get("code");
  if (!code || !/^ac_[A-Za-z0-9_]+$/.test(code)) return back("error");
  try {
    const r = await finishConnect(st.coachId, code);
    return back(r.ok ? "done" : r.why);
  } catch (err) {
    console.error("[connect] finish", err);
    return back("error");
  }
}
