import Link from "next/link";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icons";
import { NavLink } from "@/components/NavLink";
import { requireCoach } from "@/lib/auth";
import { signOut } from "@/app/actions/auth";
import { startMyTraining } from "@/app/actions/modes";
import { loadFeatures } from "@/lib/features-server";
import { RecorderProvider } from "@/components/RecorderProvider";

function ModeSwitch() {
  return (
    <form
      action={startMyTraining}
      className="modeswitch"
      data-leaves-coach
      aria-label="Use the app as"
    >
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
  { href: "/coach/settings", label: "Settings", icon: Icon.settings },
  { href: "/coach/help", label: "Help", icon: Icon.guide },
];
// Coach pages that a feature switch can hide (0075).
// Check-ins and Messages stay: a client can have them switched on even when everyone else is off.
const SWITCHED: Record<string, "tasks" | "vault" | "sessions"> = {
  "/coach/tasks": "tasks",
  "/coach/vault": "vault",
  "/coach/sessions": "sessions",
};

export default async function CoachLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, profile } = await requireCoach();
  const f = await loadFeatures(supabase);
  const nav = NAV.filter((n) => !SWITCHED[n.href] || f[SWITCHED[n.href]]);
  return (
    <RecorderProvider>
      <div className="coach">
        <aside className="side">
          <Brand sub="COACH" href="/coach" />
          <ModeSwitch />
          <nav aria-label="Coach menu">
            {nav.map((n) => (
              <NavLink key={n.href} href={n.href} exact={n.exact}>
                {n.icon}
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="foot stack" style={{ gap: 8 }}>
            <span className="small muted">
              Signed in as {profile.full_name || "Coach"}
            </span>
            <Link href="/privacy" className="small muted">
              Privacy policy
            </Link>
            <form action={signOut} data-leaves-coach>
              <button className="link small">Sign out</button>
            </form>
          </div>
        </aside>
        <div>
          <div className="coach-mtop">
            <Brand sub="COACH" href="/coach" />
            <form action={signOut} data-leaves-coach>
              <button className="link small">Sign out</button>
            </form>
            <ModeSwitch />
          </div>
          <main className="coach-main">{children}</main>
        </div>
        <div className="tabbar coach-tabbar">
          <nav aria-label="Coach menu">
            {/* Five fit on a phone; Self-guided, Tasks, Sessions, Payments, Support, Vault, Settings and Help are on the Dashboard there. */}
            {nav
              .filter(
                (n) =>
                  ![
                    "/coach/self-guided",
                    "/coach/tasks",
                    "/coach/sessions",
                    "/coach/payments",
                    "/coach/support",
                    "/coach/vault",
                    "/coach/settings",
                    "/coach/help",
                  ].includes(n.href),
              )
              .map((n) => (
                <NavLink key={n.href} href={n.href} exact={n.exact}>
                  {n.icon}
                  {n.label}
                </NavLink>
              ))}
          </nav>
        </div>
      </div>
    </RecorderProvider>
  );
}
