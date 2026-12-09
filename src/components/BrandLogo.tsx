import { getBrand } from "@/lib/brand-server";

/** The coach's full logo on the welcome, sign-in and join screens. Only when the coach has uploaded one. */
export async function BrandLogo() {
  const { BRAND_NAME, LOGO } = await getBrand();
  if (!LOGO) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={LOGO} alt={BRAND_NAME} style={{ display: "block", width: "100%", maxWidth: 300, height: "auto", margin: "4px auto 0" }} />;
}
