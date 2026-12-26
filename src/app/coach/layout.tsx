import Link from "next/link";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icons";
import { NavLink } from "@/components/NavLink";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accessState, requireCoach } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { loadCoachBilling } from "@/lib/coach-billing-server";
import { WrongAddress } from "@/components/WrongAddress";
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
  { href: "/coach/leads", label: "Leads", icon: Icon.leads },
  { href: "/coach/checkins", label: "Check-ins", icon: Icon.checkin },
  { href: "/coach/forms", label: "Forms", icon: Icon.tasks },
  { href: "/coach/self-guided", label: "Self-guided", icon: Icon.me },
  { href: "/coach/messages", label: "Messages", icon: Icon.chat },
  { href: "/coach/tasks", label: "Tasks", icon: Icon.tasks },
  { href: "/coach/sessions", label: "Sessions", icon: Icon.train },
  { href: "/coach/payments", label: "Payments", icon: Icon.card },
  { href: "/coach/support", label: "Support", icon: Icon.help },
  { href: "/coach/library", label: "Library", icon: Icon.library },
  { href: "/coach/vault", label: "Vault", icon: Icon.vault },
  { href: "/coach/settings", label: "Settings", icon: Icon.settings },
  { href: "/coach/billing", label: "Billing", icon: Icon.card },
  { href: "/coach/help", label: "Help", icon: Icon.guide },
  { href: "/coach/admin", label: "Admin", icon: Icon.shield },
];
// Coach pages that a feature switch can hide (0075).
// Check-ins and Messages stay: a client can have them switched on even when everyone else is off.
const SWITCHED: Record<string, "leads" | "tasks" | "vault" | "sessions"> = {
  "/coach/leads": "leads",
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
  const { COACH_ID } = await getBrand();
  // Another business's web address: send them to their own (0080).
  if (COACH_ID && profile.coach_id && profile.coach_id !== COACH_ID) return <WrongAddress coachId={profile.coach_id} />;
  const [f, access, billing, path, { data: isAdmin }] = await Promise.all([
    loadFeatures(supabase),
    accessState(supabase),
    loadCoachBilling(profile.coach_id),
    headers().then((h) => h.get("x-pathname") ?? ""),
    supabase.rpc("is_platform_admin"),
  ]);
  const billed = !!billing && !billing.is_owner;
  // Signed up but no card added yet: Billing first (Settings and Help still open).
  if (billed && !billing.billing_status && !/^\/coach\/(billing|settings|help)(\/|$)/.test(path)) redirect("/coach/billing");
  const nav = NAV.filter((n) => (!SWITCHED[n.href] || f[SWITCHED[n.href]]) && (n.href !== "/coach/billing" || billed) && (n.href !== "/coach/payments" || !billed) && (n.href !== "/coach/admin" || isAdmin === true));
  const note =
    access === "locked"
      ? "Your app is read only: you and your clients can see everything, but nothing can be saved until billing is sorted."
      : access === "grace"
        ? "Your last payment didn't go through. Update your card within 7 days to keep your app open."
        : null;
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
          <main className="coach-main">
            {note && path !== "/coach/billing" ? (
              <Link href="/coach/billing" className="alert" style={{ display: "block", textDecoration: "none", color: "var(--fg)", marginBottom: 12 }}>
                {note} <b>Billing ›</b>
              </Link>
            ) : null}
            {children}
          </main>
        </div>
        <div className="tabbar coach-tabbar">
          <nav aria-label="Coach menu">
            {/* Five fit on a phone; Leads (also a tab on Clients), Self-guided, Forms, Tasks, Sessions, Payments, Support, Vault, Settings and Help are on the Dashboard there. */}
            {nav
              .filter(
                (n) =>
                  ![
                    "/coach/leads",
                    "/coach/self-guided",
                    "/coach/forms",
                    "/coach/tasks",
                    "/coach/sessions",
                    "/coach/payments",
                    "/coach/support",
                    "/coach/vault",
                    "/coach/settings",
                    "/coach/billing",
                    "/coach/help",
                    "/coach/admin",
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
