import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { requireProfileAnyAccess } from "@/lib/auth";
import { businessAddress, loadCoachBilling, syncCoachCheckout } from "@/lib/coach-billing-server";
import { shortDate } from "@/lib/coach-billing";

// Back from Stripe after sign-up: all set, and here's where your app lives.
export default async function CoachWelcome({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { profile } = await requireProfileAnyAccess();
  if (profile.role !== "coach" || !profile.coach_id) redirect("/coaches/finish");
  const { session_id } = await searchParams;
  if (session_id) await syncCoachCheckout(session_id, profile.coach_id);
  const [b, address] = await Promise.all([loadCoachBilling(profile.coach_id), businessAddress(profile.coach_id)]);
  const first = (profile.full_name ?? "").split(" ")[0] || "there";
  const host = address?.replace(/^https?:\/\//, "");
  return (
    <main className="narrow no-play">
      <Brand sub="FOR COACHES" href="/coaches" />
      <span className="eyebrow" style={{ marginTop: 16 }}>
        Welcome {first}
      </span>
      <h1>
        You&apos;re in<span>your app is ready</span>
      </h1>
      {b?.billing_status === "trialing" && b.trial_ends_at ? (
        <p className="alert ok" style={{ margin: 0 }}>
          Your free month runs until {shortDate(b.trial_ends_at)}. Nothing is charged before then.
        </p>
      ) : !b?.billing_status ? (
        <p className="alert" style={{ margin: 0 }}>
          Stripe is still confirming your card. It usually takes a few seconds: refresh this page if this note stays.
        </p>
      ) : null}
      <div className="card stack" style={{ gap: 8 }}>
        <span className="muted small">Your app lives at</span>
        <b style={{ fontSize: 20, wordBreak: "break-all" }}>{host}</b>
        <span className="muted small">Bookmark it. Sign in there with the same email and password, and share it with your clients when you&apos;re ready.</span>
      </div>
      {address ? (
        <a href={`${address}/login`} className="btn primary block">
          Open my app
        </a>
      ) : null}
      <ol className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
        <li>Turn on two-step sign-in in Settings.</li>
        <li>Add your name, colour, logo and app icon in Settings › Branding.</li>
        <li>Add your first client from Clients › Add client.</li>
      </ol>
    </main>
  );
}
