import Link from "next/link";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icons";
import { NavLink } from "@/components/NavLink";
import { requireCoach } from "@/lib/auth";
import { signOut } from "@/app/actions/auth";
import { startMyTraining } from "@/app/actions/modes";

function ModeSwitch() {
  return (
    <form action={startMyTraining} className="modeswitch" aria-label="Use the app as">
      <span aria-current="page">Coach</span>
      <div>
        <button>My training</button>
      </div>
    </form>
  );
}

const NAV = [
  { href: "/coach", label: "Dashboard", icon: Icon.dash, exact: true },
  { href: "/coach/clients", label: "Clients", icon: Icon.clients },
  { href: "/coach/checkins", label: "Check-ins", icon: Icon.checkin },
  { href: "/coach/self-guided", label: "Self-guided", icon: Icon.me },
  { href: "/coach/messages", label: "Messages", icon: Icon.chat },
  { href: "/coach/tasks", label: "Tasks", icon: Icon.tasks },
  { href: "/coach/sessions", label: "Sessions", icon: Icon.train },
  { href: "/coach/payments", label: "Payments", icon: Icon.card },
  { href: "/coach/support", label: "Support", icon: Icon.help },
  { href: "/coach/library", label: "Library", icon: Icon.library },
  { href: "/coach/vault", label: "Vault", icon: Icon.vault },
];

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireCoach();
  return (
    <div className="coach">
      <aside className="side">
        <Brand sub="COACH" href="/coach" />
        <ModeSwitch />
        <nav aria-label="Coach menu">
          {NAV.map((n) => (
            <NavLink key={n.href} href={n.href} exact={n.exact}>
              {n.icon}
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="foot stack" style={{ gap: 8 }}>
          <span className="small muted">Signed in as {profile.full_name || "Coach"}</span>
          <Link href="/privacy" className="small muted">
            Privacy policy
          </Link>
          <form action={signOut}>
            <button className="link small">Sign out</button>
          </form>
        </div>
      </aside>
      <div>
        <div className="coach-mtop">
          <Brand sub="COACH" href="/coach" />
          <form action={signOut}>
            <button className="link small">Sign out</button>
          </form>
          <ModeSwitch />
        </div>
        <main className="coach-main">{children}</main>
      </div>
      <div className="tabbar coach-tabbar">
        <nav aria-label="Coach menu">
          {/* Five fit on a phone; Self-guided, Tasks, Sessions, Payments, Support and Vault are on the Dashboard there. */}
          {NAV.filter((n) => !["/coach/self-guided", "/coach/tasks", "/coach/sessions", "/coach/payments", "/coach/support", "/coach/vault"].includes(n.href)).map((n) => (
            <NavLink key={n.href} href={n.href} exact={n.exact}>
              {n.icon}
              {n.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
