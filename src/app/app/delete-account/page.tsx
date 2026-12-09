import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { requestAccountDeletion } from "@/app/actions/account";
import { getBrand } from "@/lib/brand-server";

const errors = (CONTACT_EMAIL: string): Record<string, string> => ({
  confirm: "Please tick the box to confirm.",
  save: `That didn't send. Please try again, or email ${CONTACT_EMAIL} from the address you signed up with.`,
});

/** Delete my account, from inside the app. Google Play requires it. Sends Adam a request; he deletes within 30 days. */
export default async function DeleteAccountPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { CONTACT_EMAIL } = await getBrand();
  const { supabase, user, profile, mode } = await requireClientView();
  const sp = await searchParams;
  const { data: sub } = profile.status === "self_guided" ? await supabase.from("subscriptions").select("status, cancel_at_period_end").eq("client_id", user.id).maybeSingle() : { data: null };
  const paying = !!sub && ["active", "trialing", "past_due"].includes(sub.status as string) && !sub.cancel_at_period_end;

  if (sp.sent) {
    return (
      <>
        <Link href="/app" className="small">
          ← Home
        </Link>
        <span className="eyebrow">Delete my account</span>
        <h1>
          Request sent<span>I&apos;ll take it from here</span>
        </h1>
        <p className="card" style={{ margin: 0 }}>
          I&apos;ll delete your account and everything in it within 30 days, usually much sooner, and email you when it&apos;s done. Changed your mind? Just let me know through Help or Messages.
        </p>
      </>
    );
  }

  return (
    <>
      <Link href="/app/help" className="small">
        ← Help
      </Link>
      <span className="eyebrow">Your account</span>
      <h1>
        Delete my<span>account</span>
      </h1>
      <div className="card small">
        <b>What gets deleted</b>
        <span className="muted">
          Your account and sign-in, your sign-up and health answers, food diary, workouts, weigh-ins, check-ins, messages, and all your progress photos and videos. It can&apos;t be undone.
        </span>
        <b>What we have to keep</b>
        <span className="muted">
          Records of any payments, which the law says we keep for tax. Stripe keeps its own payment records for self-guided members.
        </span>
      </div>
      {paying ? (
        <p className="alert small" style={{ margin: 0 }}>
          You still have a self-guided subscription running. Deleting your account cancels it, and I&apos;ll make sure you&apos;re not charged again.
        </p>
      ) : null}
      {sp.error && errors(CONTACT_EMAIL)[sp.error] ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {errors(CONTACT_EMAIL)[sp.error]}
        </p>
      ) : null}
      {mode === "client" ? (
        <form action={requestAccountDeletion} className="stack">
          <label className="field">
            <span>Anything you&apos;d like me to know? (optional)</span>
            <textarea name="why" rows={3} maxLength={1000} />
          </label>
          <label className="check">
            <input type="checkbox" name="confirm" required />
            <span>I understand my account and everything in it will be deleted for good.</span>
          </label>
          <button className="btn danger block">Delete my account</button>
          <span className="muted small" style={{ textAlign: "center" }}>
            This sends me a request. I delete it within 30 days and email you when it&apos;s done.
          </span>
        </form>
      ) : (
        <p className="card muted small" style={{ margin: 0 }}>
          Clients ask for deletion from here. You&apos;ll see it in Coach, then Support.
        </p>
      )}
    </>
  );
}
