import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { LeadForm } from "@/components/leads/LeadForm";

export default async function NewLeadPage() {
  await requireCoach();
  return (
    <>
      <Link href="/coach/leads" className="small">
        ← All leads
      </Link>
      <h1>New lead</h1>
      <div className="card">
        <LeadForm />
      </div>
    </>
  );
}
