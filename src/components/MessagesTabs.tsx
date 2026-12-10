import Link from "next/link";

/** Clients | Groups | Scheduled switch at the top of the coach's Messages pages. */
export function MessagesTabs({ active, clients, groups }: { active: "clients" | "groups" | "scheduled"; clients: number; groups: number }) {
  const tab = (key: typeof active, href: string, label: string) => (
    <Link href={href} className={active === key ? "on" : undefined} aria-current={active === key ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <nav className="seg" aria-label="Messages">
      {tab("clients", "/coach/messages", `Clients${clients ? ` · ${clients} new` : ""}`)}
      {tab("groups", "/coach/messages/groups", `Groups${groups ? ` · ${groups} new` : ""}`)}
      {tab("scheduled", "/coach/messages/scheduled", "Scheduled")}
    </nav>
  );
}

/** One-off | Sequences | Check-in nudge, under Scheduled. */
export function ScheduledTabs({ active }: { active: "one" | "sequences" | "nudge" }) {
  const tab = (key: typeof active, href: string, label: string) => (
    <Link href={href} className={active === key ? "on" : undefined} aria-current={active === key ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <nav className="seg" aria-label="Scheduled">
      {tab("one", "/coach/messages/scheduled", "One-off")}
      {tab("sequences", "/coach/messages/scheduled/sequences", "Sequences")}
      {tab("nudge", "/coach/messages/scheduled/nudge", "Check-in nudge")}
    </nav>
  );
}
