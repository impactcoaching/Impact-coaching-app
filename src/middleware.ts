import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { OWNER_SLUG, PLATFORM_DOMAIN, isPlatformHost } from "@/lib/brand";

// The owner's own coaching pages now live on their coach address (impactcoaching.impactcoachingapp.com), like
// any coach's. Links already shared (Instagram bio, posts, emails) to these on the bare domain are sent there,
// keeping ?from=ig and any other tags.
const OWNER_PAGES = ["/coaching", "/join", "/start", "/ig", "/shred"];
// The coach website belongs on the bare domain.
const PLATFORM_PAGES = ["/coaches", "/coaches/tour"];

const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(p + "/"));

export async function middleware(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const path = request.nextUrl.pathname;
  if (OWNER_SLUG && isPlatformHost(host) && under(path, OWNER_PAGES)) {
    return NextResponse.redirect(`https://${OWNER_SLUG}.${PLATFORM_DOMAIN}${path}${request.nextUrl.search}`, 307);
  }
  if (OWNER_SLUG && host?.toLowerCase().split(":")[0].endsWith("." + PLATFORM_DOMAIN) && !isPlatformHost(host) && PLATFORM_PAGES.includes(path)) {
    return NextResponse.redirect(`https://${PLATFORM_DOMAIN}${path}${request.nextUrl.search}`, 307);
  }
  return updateSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp|mp4|wasm|mjs)$).*)"],
};
