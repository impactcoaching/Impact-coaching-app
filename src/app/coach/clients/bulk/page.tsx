import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { BULK_MAX } from "@/lib/bulk-clients";
import { BulkAddClients } from "./BulkAddClients";

export default async function BulkAddPage() {
  const { supabase } = await requireCoach();
  const { data: room } = await supabase.rpc("my_client_room");
  const r = Array.isArray(room) ? (room[0] as { clients: number; cap: number } | undefined) : undefined;
  // Owner businesses have no real cap (100000): don't show it.
  const left = r && r.cap < 100000 ? Math.max(0, r.cap - r.clients) : null;
  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>
        Add<span>several clients</span>
      </h1>
      <div style={{ maxWidth: 760 }}>
        <BulkAddClients max={left == null ? BULK_MAX : Math.min(BULK_MAX, left)} left={left} />
      </div>
    </>
  );
}
