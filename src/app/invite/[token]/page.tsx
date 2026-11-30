import Link from "next/link";
import { Brand } from "@/components/Brand";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteMatches, splitToken } from "@/lib/invite";
import { InviteForm } from "./InviteForm";

export const metadata = { title: "Your Impact Coaching app", robots: { index: false, follow: false } };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parts = splitToken(decodeURIComponent(token));
  const admin = createAdminClient();
  const user = parts && admin ? (await admin.auth.admin.getUserById(parts.userId)).data?.user : null;
  const ok = Boolean(parts && user?.email && inviteMatches(parts.secret, user.app_metadata));
  const first = String(user?.user_metadata?.full_name ?? "").split(" ")[0] || "there";

  return (
    <main className="narrow">
      <Brand sub="COACHING" />
      {ok ? (
        <>
          <h1>
            Hi {first}
            <span>welcome in</span>
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            Adam has set you up on the app. Pick a password, then fill in a few details so he can build your plan.
          </p>
          <div className="card">
            <InviteForm token={decodeURIComponent(token)} email={user!.email!} />
          </div>
        </>
      ) : (
        <>
          <h1>
            Link<span>not working</span>
          </h1>
          <div className="card stack">
            <p style={{ margin: 0 }}>This link has run out or has already been used.</p>
            <p className="muted" style={{ margin: 0 }}>
              If you&apos;ve already picked a password, sign in. If not, ask Adam to send you a new link.
            </p>
            <Link href="/login" className="btn primary block">
              Sign in
            </Link>
          </div>
        </>
      )}
    </main>
  );
}
