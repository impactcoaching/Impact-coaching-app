import type { MetadataRoute } from "next";
import { getBrand } from "@/lib/brand-server";

// Lets Chrome (Android and computer) offer "Install app" and gives the home screen the Impact icon.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { BRAND_NAME, BRAND_SHORT, COACH_NAME, ICON_DIR } = await getBrand();
  return {
    name: BRAND_NAME,
    short_name: BRAND_SHORT,
    description: `Your training, nutrition and check-ins with ${COACH_NAME}, in one place.`,
    id: "/",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#060607",
    theme_color: "#060607",
    orientation: "portrait",
    lang: "en-GB",
    icons: [
      { src: `${ICON_DIR}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${ICON_DIR}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${ICON_DIR}/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
