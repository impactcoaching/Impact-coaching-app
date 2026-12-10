import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Profile } from "@/lib/auth";

/**
 * Top-corner links on public pages (coach site, coaching page). Signed out: whatever the page passes (its sign-in
 * links). Signed in: "My app" and Sign out, so no one is stuck signed in on a page with no way out.
 */
export async function AccountLinks({ children, className }: { children: ReactNode; className?: string }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <>{children}</>;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle<Profile>();
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {profile ? <Link href={homeFor(profile)}>My app</Link> : null}
      <form action={signOut} style={{ display: "inline" }}>
        <button className="link small">Sign out</button>
      </form>
    </span>
  );
}

/** Just a Sign out link, for set-up pages that are already signed in (sign-up questions, coach finish). */
export function SignOutLink() {
  return (
    <form action={signOut} style={{ display: "inline" }}>
      <button className="link small">Sign out</button>
    </form>
  );
}
