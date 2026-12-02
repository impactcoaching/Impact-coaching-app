import Link from "next/link";
import { BRAND_NAME, WORDMARK } from "@/lib/brand";

export function Brand({ sub, href = "/" }: { sub?: string; href?: string }) {
  return (
    <Link href={href} className="brand" aria-label={`${BRAND_NAME} home`}>
      {WORDMARK}<b>.</b>
      {sub ? <small>{sub}</small> : null}
    </Link>
  );
}
