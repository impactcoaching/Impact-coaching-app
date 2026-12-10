import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadFeatures } from "@/lib/features-server";
import type { FeatureKey } from "@/lib/features";

const TABS = [
  { key: "overview", label: "Overview", href: (id: string) => `/coach/clients/${id}` },
  { key: "roadmap", label: "Roadmap", href: (id: string) => `/coach/clients/${id}/roadmap` },
  { key: "diary", label: "Diary", href: (id: string) => `/coach/clients/${id}/diary` },
  { key: "training", label: "Training", href: (id: string) => `/coach/clients/${id}/training` },
  { key: "cardio", label: "Cardio", href: (id: string) => `/coach/clients/${id}/cardio` },
  { key: "habits", label: "Habits", href: (id: string) => `/coach/clients/${id}/habits` },
  { key: "nutrition", label: "Nutrition", href: (id: string) => `/coach/clients/${id}/nutrition` },
  { key: "supplements", label: "Supplements", href: (id: string) => `/coach/clients/${id}/supplements` },
  { key: "peak", label: "Peak week", href: (id: string) => `/coach/clients/${id}/peak` },
  { key: "stage", label: "Stage", href: (id: string) => `/coach/clients/${id}/stage` },
  { key: "checkins", label: "Check-ins", href: (id: string) => `/coach/clients/${id}/checkins` },
  { key: "forms", label: "Forms", href: (id: string) => `/coach/clients/${id}/forms` },
  { key: "messages", label: "Messages", href: (id: string) => `/coach/messages/${id}` },
];
// Tabs a feature switch hides for this client (0075).
const SWITCH: Record<string, FeatureKey> = { roadmap: "roadmap", cardio: "cardio", habits: "habits", supplements: "supps", peak: "peak", stage: "stage", checkins: "checkins", messages: "messages" };

/** self: the coach's own training, which has no overview or messages. */
export async function ClientTabs({ id, active, self }: { id: string; active: string; self?: boolean }) {
  const f = await loadFeatures(await createClient(), id);
  // The tab you're on always shows, so a switched-off page never strands you.
  const on = (key: string) => key === active || !SWITCH[key] || f[SWITCH[key]];
  return (
    <nav className="ptabs" aria-label="Client sections">
      {TABS.filter((t) => (!self || (t.key !== "overview" && t.key !== "messages" && t.key !== "forms")) && on(t.key)).map((t) => (
        <Link key={t.key} href={t.href(id)} aria-current={active === t.key ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
