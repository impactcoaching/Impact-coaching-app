import type { MetadataRoute } from "next";

// Lets Chrome (Android and computer) offer "Install app" and gives the home screen the Impact icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Impact Coaching",
    short_name: "Impact",
    description: "Your training, nutrition and check-ins with Adam, in one place.",
    id: "/",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#060607",
    theme_color: "#060607",
    orientation: "portrait",
    lang: "en-GB",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
