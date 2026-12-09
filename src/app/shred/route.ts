import { NextResponse, type NextRequest } from "next/server";

// Short link for the New Year shred: impactcoachingapp.com/shred -> its join page (a fixed-term package, 0077).
// Keeps ?from=ig so sign-ups still show "via Instagram".
export function GET(req: NextRequest) {
  const from = req.nextUrl.searchParams.get("from") === "ig" ? "?from=ig" : "";
  return NextResponse.redirect(new URL(`/offer/shred${from}`, req.url), 307);
}
