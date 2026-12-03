import Link from "next/link";

/** Folders and Recipes tabs at the top of the Vault (coach and client). */
export function VaultTabs({ base, on }: { base: "/coach/vault" | "/app/vault"; on: "folders" | "recipes" }) {
  return (
    <nav className="ptabs" aria-label="Vault">
      <Link href={base} aria-current={on === "folders" ? "page" : undefined}>
        Folders
      </Link>
      <Link href={`${base}/recipes`} aria-current={on === "recipes" ? "page" : undefined}>
        Recipes
      </Link>
    </nav>
  );
}
