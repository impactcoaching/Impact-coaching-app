import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { saveHabits } from "@/app/actions/habits";

const IDEAS = ["7 to 8 hours of sleep", "Protein at every meal", "Two pieces of fruit and plenty of veg", "Hit your step target", "Ten minutes outside before 10am", "Phone away an hour before bed"];

export default async function HabitsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";
  const { data: settings } = await supabase.from("client_settings").select("habits").eq("client_id", id).maybeSingle();
  const habits: string[] = Array.isArray(settings?.habits) ? settings.habits : [];

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="habits" self={self} />
      {sp.saved ? <p className="alert ok small" style={{ margin: 0 }}>Saved. {first} can see these on their Home page.</p> : null}
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>Couldn&apos;t save the habits. If this keeps happening, SQL 0023 may not have been run yet.</p> : null}
      <form action={saveHabits} className="card">
        <input type="hidden" name="client_id" value={c.id} />
        <div>
          <h2>Daily habits</h2>
          <p className="muted small" style={{ margin: "4px 0 0" }}>
            The small things you want {first} to do every day. They show on {first}&apos;s Home page and in their plan PDF. Up to 12.
          </p>
        </div>
        <label className="field">
          One habit per line
          <textarea className="ctl" name="habits" rows={8} defaultValue={habits.join("\n")} placeholder={IDEAS.slice(0, 4).join("\n")} />
        </label>
        <p className="muted small" style={{ margin: 0 }}>
          Ideas: {IDEAS.join(" · ")}
        </p>
        <button className="btn primary" style={{ alignSelf: "flex-start" }}>
          Save habits
        </button>
      </form>
    </>
  );
}
