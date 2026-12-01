import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { STATUS_LABEL, helpPlanFor, topicLabel, usesSupportForm } from "@/lib/help";


export default async function MyRequests() {
  const { supabase, user, profile } = await requireClientView();
  if (!usesSupportForm(helpPlanFor(profile.status))) redirect("/app/messages");
  const { data } = await supabase.from("support_requests").select("id, topic, subject, status, updated_at").eq("client_id", user.id).order("updated_at", { ascending: false });
  const list = data ?? [];
  return (
    <>
      <Link href="/app/help" className="small">
        ← Help
      </Link>
      <span className="eyebrow">Support</span>
      <h1>My requests</h1>
      {list.length ? (
        <div className="help-list">
          {list.map((r) => (
            <Link key={r.id} href={`/app/help/requests/${r.id}`}>
              <span>
                {r.subject}
                <small>{topicLabel(r.topic)}</small>
              </span>
              <span className={`chip${r.status === "answered" ? " pink" : ""}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="card muted small" style={{ margin: 0 }}>
          Nothing yet. If the help articles don&apos;t answer it, <Link href="/app/help/contact">send me a message</Link>.
        </p>
      )}
    </>
  );
}
