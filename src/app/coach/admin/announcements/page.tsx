import { requireAdmin } from "@/lib/admin-server";
import { endAnnouncement } from "@/app/actions/admin";
import { shortDate } from "@/lib/coach-billing";
import { AnnouncementForm } from "./AnnouncementForm";
import { WelcomeVideoForm } from "./WelcomeVideoForm";

type Row = { id: string; body: string; link: string | null; starts_at: string; ends_at: string | null };

export default async function AdminAnnouncements() {
  const { supabase } = await requireAdmin();
  const [{ data, error }, { data: video }] = await Promise.all([
    supabase.from("announcements").select("id, body, link, starts_at, ends_at").order("created_at", { ascending: false }).limit(30).returns<Row[]>(),
    supabase.from("platform_settings").select("value").eq("key", "welcome_video").maybeSingle<{ value: string | null }>(),
  ]);
  const now = Date.now();
  const live = (data ?? []).filter((a) => !a.ends_at || Date.parse(a.ends_at) > now);
  const past = (data ?? []).filter((a) => a.ends_at && Date.parse(a.ends_at) <= now);
  return (
    <>
      <h1>
        Announcements<span>on every coach&apos;s dashboard</span>
      </h1>
      {error ? <p className="alert">Run 0081_master_admin.sql in Supabase to post these.</p> : null}
      <AnnouncementForm />
      {live.length ? <h2 style={{ marginBottom: 0 }}>Showing now</h2> : null}
      {live.map((a) => (
        <div key={a.id} className="card stack" style={{ gap: 6 }}>
          <span>{a.body}</span>
          {a.link ? <span className="muted small">{a.link}</span> : null}
          <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
            <span className="muted small">{a.ends_at ? `Until ${shortDate(a.ends_at)}` : "No end date"}</span>
            <form action={endAnnouncement}>
              <input type="hidden" name="id" value={a.id} />
              <button className="link small">Take down</button>
            </form>
          </div>
        </div>
      ))}
      {past.length ? <h2 style={{ marginBottom: 0 }}>Ended</h2> : null}
      {past.map((a) => (
        <div key={a.id} className="small muted">
          {shortDate(a.starts_at)}: {a.body}
        </div>
      ))}
      <h2 style={{ marginBottom: 0 }}>New coaches</h2>
      <WelcomeVideoForm url={video?.value ?? null} />
    </>
  );
}
