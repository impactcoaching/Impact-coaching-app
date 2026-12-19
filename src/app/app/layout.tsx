import { redirect } from "next/navigation";
import { getBrand } from "@/lib/brand-server";
import { headers } from "next/headers";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icons";
import { NavLink } from "@/components/NavLink";
import { requireClientView } from "@/lib/auth";
import { backToCoach } from "@/app/actions/modes";
import { signOut } from "@/app/actions/auth";
import { IntroReel } from "@/components/IntroReel";
import { Tour } from "@/components/Tour";
import Link from "next/link";
import { trialOver } from "@/lib/trial";
import { subscriptionOk } from "@/lib/self-guided";
import { SubBanner } from "@/components/SubBanner";
import { WorkoutInProgress } from "@/components/WorkoutInProgress";
import { PaymentBlocked } from "@/components/PaymentBlocked";
import { loadClientPayment } from "@/lib/payments-server";
import { allowedWhenBlocked, longDay } from "@/lib/payments";
import { todayIn } from "@/lib/nutrition";
import { loadFeatures } from "@/lib/features-server";
import { featureForPath } from "@/lib/features";
import { WrongAddress } from "@/components/WrongAddress";
import { accessState } from "@/lib/auth";

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const { SITE_DOMAIN, COACH_ID } = await getBrand();
  const { supabase, profile, viewer, mode } = await requireClientView();
  // Another coach's web address: point them to their own (0080).
  if (COACH_ID && viewer.coach_id && viewer.coach_id !== COACH_ID) return <WrongAddress coachId={viewer.coach_id} />;
  if (mode === "client" && profile.status === "signing_up") redirect("/welcome");
  if (mode === "client" && profile.status === "ended") redirect("/ended");
  const first = (profile.full_name ?? "").split(" ")[0];
  const name = profile.full_name || "this client";
  const selfGuided = profile.status === "self_guided";
  // Self-guided: they can add things only while their subscription is paid up (can_add() in the database says the same).
  // Coaching packages paid in the app (0068). Nobody without a package set up is ever paused.
  const coached = profile.role === "client" && ["active", "paused"].includes(profile.status);
  // Everything the frame needs, fetched at once rather than one after another.
  const [sub, pay, path, f, access] = await Promise.all([
    selfGuided ? supabase.from("subscriptions").select("status, past_due_since").eq("client_id", profile.id).maybeSingle().then((r) => r.data) : Promise.resolve(null),
    coached ? loadClientPayment(supabase, profile.id, todayIn(profile.time_zone)).then((r) => r.state) : Promise.resolve(null),
    headers().then((h) => h.get("x-pathname") ?? ""),
    // Feature switches (0075): a switched-off page goes back to Home, and its links are hidden.
    loadFeatures(supabase, profile.id),
    accessState(supabase),
  ]);
  const subNote = !selfGuided || subscriptionOk(sub)
    ? sub && (sub.status === "past_due" || sub.status === "unpaid")
      ? "Your last payment didn't go through. Update your card within 7 days to keep adding to your app."
      : null
    : !sub || sub.status === "none" || sub.status.startsWith("incomplete")
      ? "Add your card to start your free days and unlock your plan."
      : "Your subscription isn't active, so you can look back at everything but not add anything new.";
  const blocked = pay?.state === "blocked" ? pay : null;
  const offKey = featureForPath(path);
  if (offKey && !f[offKey]) redirect("/app");
  if (/^\/app\/checkin(\/|$)/.test(path) && !f.checkins && !selfGuided) redirect("/app");
  if (/^\/app\/train\/mine(\/|$)/.test(path) && !f.own && !selfGuided) redirect("/app/train");
  const onHome = path === "/app" || !path;
  // Viewing as a client, a workout can be logged with them in person. Everything else stays read only.
  const logging = mode === "view" && /^\/app\/train\/[0-9a-f-]{36}$/i.test(path);
  // Paused for payment: Home (which says why and how to pay), paying, and Help only.
  if (blocked && mode === "client" && path && !allowedWhenBlocked(path)) redirect("/app");
  const payNote =
    pay?.state === "failing"
      ? pay.reason === "failed"
        ? `Your last payment didn't go through. Pay before ${longDay(pay.pauseOn)} to keep your plan open.`
        : pay.reason === "bank"
          ? `Your next payment is due. Pay by bank transfer before ${longDay(pay.pauseOn)} to keep your plan open.`
          : `Your coaching needs paying before ${longDay(pay.pauseOn)} to keep your plan open.`
      : pay?.state === "due"
        ? "Your coaching package is ready to pay."
        : null;
  return (
    <>
      {mode === "client" && profile.intro_seen_at === null ? <IntroReel first={first} /> : null}
      <div className="capp">
        <div className="capp-top">
          <Brand href="/app" />
          {mode === "client" ? (
            <div className="capp-top-right">
              {pay && pay.state !== "none" ? (
                <Link href="/app/pay" className="small no-play" style={{ color: "var(--fg)" }}>
                  Payments
                </Link>
              ) : null}
              {f.history ? (
                <Link href="/app/history" className="small" style={{ color: "var(--fg)" }}>
                  History
                </Link>
              ) : null}
              <Link href="/app/help" className="small" style={{ color: "var(--fg)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 18, height: 18, display: "inline-flex" }}>{Icon.help}</span>Help
              </Link>
              <form action={signOut}>
                <button className="link small">Sign out</button>
              </form>
            </div>
          ) : (
            // A coach in My training or View as client: back to the coach side, or sign out from here.
            <div className="capp-top-right">
              <form action={backToCoach}>
                <input type="hidden" name="to" value={mode === "view" ? "client" : "coach"} />
                <button className="btn small">Back to coaching</button>
              </form>
              <form action={signOut}>
                <button className="link small">Sign out</button>
              </form>
            </div>
          )}
        </div>
        {logging ? (
          <div className="modebar view">
            <b>Logging for {name}.</b> Finish workout saves it to their Recent workouts.
          </div>
        ) : mode === "view" ? (
          <div className="modebar view">
            <b>Viewing as {name}.</b> Read only. To log a workout with them, tap Start on a session in Train.
          </div>
        ) : mode === "me" ? (
          <div className="modebar">
            <b>My training.</b> You&apos;re using the app as a client.{" "}
            <Link href={`/coach/clients/${profile.id}/training`}>Write my programme ›</Link>
          </div>
        ) : null}
        {mode !== "me" && trialOver(profile) ? (
          <>
            <Link href="/app/join-coaching" className="alert no-play" style={{ textDecoration: "none", color: "var(--fg)" }}>
              Your free trial has finished, so you can look back at everything but not add anything new. <b>See coaching options ›</b>
            </Link>
            <div className="play-only">
              <p className="alert" style={{ margin: 0 }}>
                Your free trial has finished, so you can look back at everything but not add anything new. To carry on, visit <b>{SITE_DOMAIN}</b> in your browser.
              </p>
            </div>
          </>
        ) : null}
        {mode === "client" && access === "locked" ? (
          <p className="alert" style={{ margin: 0 }}>
            Your app is read only for now: you can see everything, but saving is paused. Nothing is lost.
          </p>
        ) : null}
        {mode !== "me" && subNote ? <SubBanner text={subNote} /> : null}
        {payNote && path !== "/app/pay" ? (
          <Link href="/app/pay" className="alert no-play" style={{ textDecoration: "none", color: "var(--fg)" }}>
            {payNote} <b>Sort it here ›</b>
          </Link>
        ) : null}
        {mode === "view" && !logging ? (
          <fieldset disabled className="readonly">
            {blocked && onHome ? <PaymentBlocked state={blocked} first={first || "there"} readOnly /> : children}
          </fieldset>
        ) : blocked && onHome ? (
          <PaymentBlocked state={blocked} first={first || "there"} readOnly={false} />
        ) : (
          children
        )}
      </div>
      <WorkoutInProgress userId={profile.id} />
      {blocked && mode === "client" ? null : (
        <div className="tabbar">
        <nav aria-label="Main">
          <NavLink href="/app" exact>{Icon.home}Home</NavLink>
          <NavLink href="/app/train">{Icon.train}Train</NavLink>
          <NavLink href="/app/food">{Icon.food}Nutrition</NavLink>
          {f.checkins || selfGuided ? <NavLink href="/app/checkin">{Icon.checkin}Check-in</NavLink> : null}
          {selfGuided ? (
            <NavLink href="/app/subscribe">{Icon.me}Account</NavLink>
          ) : f.messages ? (
            <NavLink href="/app/messages">{Icon.chat}Messages</NavLink>
          ) : null}
        </nav>
        </div>
      )}
      {mode === "client" && !blocked ? <Tour /> : null}
    </>
  );
}
