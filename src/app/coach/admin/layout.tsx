import Link from "next/link";
import { NavLink } from "@/components/NavLink";
import { requireAdmin } from "@/lib/admin-server";

// The platform owner's admin screen (0081). Counts and settings per business only: never a coach's client data.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { twoStep } = await requireAdmin();
  return (
    <>
      <span className="eyebrow">Admin</span>
      <nav className="ptabs" aria-label="Admin sections">
        <NavLink href="/coach/admin" exact>
          Coaches
        </NavLink>
        <NavLink href="/coach/admin/announcements">Announcements</NavLink>
        <NavLink href="/coach/admin/audit">Audit log</NavLink>
      </nav>
      {twoStep ? (
        children
      ) : (
        <div className="card stack" style={{ gap: 8 }}>
          <b>Turn on two-step sign-in first</b>
          <span className="muted small">The admin screen changes other coaches&apos; accounts, so it needs your authenticator app as well as your password.</span>
          <Link href="/coach/settings#two-step" className="btn primary" style={{ alignSelf: "flex-start" }}>
            Set up two-step sign-in
          </Link>
        </div>
      )}
    </>
  );
}
