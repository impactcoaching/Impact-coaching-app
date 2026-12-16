import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { AddClientForm } from "./AddClientForm";

export default async function AddClientPage() {
  await requireCoach();
  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>
        Add<span>a client</span>
      </h1>
      <div style={{ maxWidth: 520 }}>
        <AddClientForm />
        <p className="small muted">
          Moving lots over? <Link href="/coach/clients/bulk">Add several at once</Link>.
        </p>
      </div>
    </>
  );
}
