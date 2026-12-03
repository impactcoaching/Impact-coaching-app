import { BRAND_NAME, LOGO } from "@/lib/brand";

/** The coach's full logo on the welcome, sign-in and join screens. Only on a copy that sets NEXT_PUBLIC_LOGO. */
export function BrandLogo() {
  if (!LOGO) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={LOGO} alt={BRAND_NAME} style={{ display: "block", width: "100%", maxWidth: 300, height: "auto", margin: "4px auto 0" }} />;
}
