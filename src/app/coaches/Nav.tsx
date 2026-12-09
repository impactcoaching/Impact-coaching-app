import Link from "next/link";
import { Brand } from "@/components/Brand";

export function CoachNav() {
  return (
    <nav className="cw-nav">
      <Brand sub="FOR COACHES" href="/coaches" />
      <div className="cw-nav-links">
        <Link href="/coaches/tour">Feature tour</Link>
        <Link href="/coaches#price">Price</Link>
        <Link href="/login">Sign in</Link>
        <Link href="/coaches#look" className="btn primary small">
          Book a look
        </Link>
      </div>
    </nav>
  );
}
