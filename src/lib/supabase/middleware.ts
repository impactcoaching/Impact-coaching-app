import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/join", "/auth", "/privacy", "/terms", "/coaching", "/coaches", "/ig", "/start", "/invite", "/api/client-error", "/api/stripe/webhook", "/api/stripe/connect", "/api/cron", "/delete-account", "/.well-known"];

export async function updateSession(request: NextRequest) {
  // The client app's frame reads this to keep a client whose plan is paused for payment on Home, Pay and Help.
  request.headers.set("x-pathname", request.nextUrl.pathname);
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(toSet) {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Speed: getSession reads the sign-in cookie and only talks to the auth server when the token needs
  // refreshing (about once an hour). getClaims went to the auth server on every page and every link prefetch
  // (this project's tokens use a shared secret), and middleware runs near the person, so from New Zealand
  // that was a trip to London before each page even started. This check only decides whether to send someone
  // to sign in: every page still verifies the user with getUser (lib/auth.ts), and the database's row level
  // security still checks every query.
  const { data } = await supabase.auth.getSession();
  const user = data.session ? true : null;

  const path = request.nextUrl.pathname;
  const isPublic = path === "/" || PUBLIC_PATHS.some((p) => path.startsWith(p));
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return response;
}
