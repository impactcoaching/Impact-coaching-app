import Link from "next/link";
import { getBrand } from "@/lib/brand-server";

export async function Brand({ sub, href = "/" }: { sub?: string; href?: string }) {
  const { BRAND_NAME, WORDMARK } = await getBrand();
  return (
    <Link href={href} className="brand" aria-label={`${BRAND_NAME} home`}>
      {WORDMARK}<b>.</b>
      {sub ? <small>{sub}</small> : null}
    </Link>
  );
}
