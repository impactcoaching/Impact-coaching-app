import type { requireProfile } from "@/lib/auth";
import type { PickClient } from "@/components/MemberPicker";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

/** Clients who can be put in a group: coaching clients and trials (not self-guided, signing up or ended). */
export async function loadPickClients(supabase: Supa): Promise<PickClient[]> {
  const [{ data: profiles }, { data: intake }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").in("status", ["active", "paused", "pending", "trial"]).order("full_name"),
    supabase.from("client_intake").select("client_id, competes, comp_phase"),
  ]);
  const tag = new Map((intake ?? []).map((i) => [i.client_id as string, i.competes ? ((i.comp_phase === "offseason" ? "offseason" : "prep") as PickClient["tag"]) : null]));
  return (profiles ?? []).map((p) => ({ id: p.id, name: p.full_name || "Client", tag: tag.get(p.id) ?? null }));
}
