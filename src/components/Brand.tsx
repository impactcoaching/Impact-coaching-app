import Link from "next/link";
import { getBrand } from "@/lib/brand-server";

/** The top-left business mark. Shows the coach's logo when they've added one, otherwise the wordmark.
 *  Pages that already show the big logo (BrandLogo) pass text so it isn't on screen twice. */
export async function Brand({ sub, href = "/", text = false }: { sub?: string; href?: string; text?: boolean }) {
  const { BRAND_NAME, WORDMARK, LOGO } = await getBrand();
  return (
    <Link href={href} className={LOGO && !text ? "brand brand-logo" : "brand"} aria-label={`${BRAND_NAME} home`}>
      {LOGO && !text ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={LOGO} alt={BRAND_NAME} />
      ) : (
        <>
          {WORDMARK}
          <b>.</b>
        </>
      )}
      {sub ? <small>{sub}</small> : null}
    </Link>
  );
}
