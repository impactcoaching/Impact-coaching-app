import Link from "next/link";
import { Brand } from "@/components/Brand";
import { AccountLinks } from "@/components/AccountLinks";

// The coach website's top bar. Both logins sit top right: coaches and clients use the same sign-in, and each
// person lands in their own business's app (or is pointed to their coach's web address).
export function CoachNav() {
  return (
    <nav className="cw-nav">
      <Brand sub="FOR COACHES" href="/" />
      <div className="cw-nav-links">
        <Link href="/coaches/tour">Feature tour</Link>
        <Link href="/#price" className="no-play">
          Price
        </Link>
        <Link href="/#look" className="btn primary small">
          Book a look
        </Link>
        <AccountLinks className="cw-nav-login">
          <span className="cw-nav-login">
            <Link href="/login?as=coach">Coach login</Link>
            <Link href="/login">Client login</Link>
          </span>
        </AccountLinks>
      </div>
    </nav>
  );
}
