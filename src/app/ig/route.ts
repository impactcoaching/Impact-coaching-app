import { NextResponse, type NextRequest } from "next/server";

// Short link for the Instagram bio: impactcoachingapp.com/ig -> the coaching page, tagged so sign-ups show "via Instagram".
export function GET(req: NextRequest) {
  return NextResponse.redirect(new URL("/coaching?from=ig", req.url), 307);
}
