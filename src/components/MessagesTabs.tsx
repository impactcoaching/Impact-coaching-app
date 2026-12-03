import Link from "next/link";

/** Clients | Groups switch at the top of the coach's Messages pages. */
export function MessagesTabs({ active, clients, groups }: { active: "clients" | "groups"; clients: number; groups: number }) {
  return (
    <nav className="seg" aria-label="Messages">
      <Link href="/coach/messages" className={active === "clients" ? "on" : undefined} aria-current={active === "clients" ? "page" : undefined}>
        Clients{clients ? ` · ${clients} new` : ""}
      </Link>
      <Link href="/coach/messages/groups" className={active === "groups" ? "on" : undefined} aria-current={active === "groups" ? "page" : undefined}>
        Groups{groups ? ` · ${groups} new` : ""}
      </Link>
    </nav>
  );
}
