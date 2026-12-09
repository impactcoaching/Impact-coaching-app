import { signOut } from "@/app/actions/auth";
import { businessAddress } from "@/lib/coach-billing-server";

/**
 * Signed in on another coach's web address (or the main one): each business's app has its own address and look,
 * so send them to theirs rather than show their account in someone else's colours.
 */
export async function WrongAddress({ coachId }: { coachId: string }) {
  const address = await businessAddress(coachId);
  return (
    <main className="narrow">
      <span className="eyebrow">Wrong door</span>
      <h1>
        Your app<span>lives elsewhere</span>
      </h1>
      <p className="muted">You&apos;re signed in, but your app is at a different web address. Open it there and sign in with the same email and password.</p>
      {address ? (
        <a href={`${address}/login`} className="btn primary block">
          Go to {address.replace(/^https?:\/\//, "")}
        </a>
      ) : null}
      <form action={signOut}>
        <button className="btn block">Sign out</button>
      </form>
    </main>
  );
}
