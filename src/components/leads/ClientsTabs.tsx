import Link from "next/link";

/** Clients | Leads switch at the top of both pages (the phone's bottom bar only has room for Clients). */
export function ClientsTabs({ active }: { active: "clients" | "leads" }) {
  return (
    <nav className="seg" aria-label="Clients and leads">
      <Link href="/coach/clients" className={active === "clients" ? "on" : undefined} aria-current={active === "clients" ? "page" : undefined}>
        Clients
      </Link>
      <Link href="/coach/leads" className={active === "leads" ? "on" : undefined} aria-current={active === "leads" ? "page" : undefined}>
        Leads
      </Link>
    </nav>
  );
}
