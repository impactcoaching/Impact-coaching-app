import Link from "next/link";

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
  { key: "messages", label: "Messages", href: (id: string) => `/coach/messages/${id}` },
];

/** self: the coach's own training, which has no overview or messages. */
export function ClientTabs({ id, active, self }: { id: string; active: string; self?: boolean }) {
  return (
    <nav className="ptabs" aria-label="Client sections">
      {TABS.filter((t) => !self || (t.key !== "overview" && t.key !== "messages")).map((t) => (
        <Link key={t.key} href={t.href(id)} aria-current={active === t.key ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
