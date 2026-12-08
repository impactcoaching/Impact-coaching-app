import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";
import { ViewportFix } from "@/components/ViewportFix";
import { ACCENT, ACCENT_HI, ACCENT_RGB, BRAND_NAME, BRAND_SHORT, COACH_NAME, ICON_DIR, mix } from "@/lib/brand";

const display = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
});
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: `Your training, nutrition and check-ins with ${COACH_NAME}, in one place.`,
  applicationName: BRAND_NAME,
  appleWebApp: { capable: true, title: BRAND_SHORT, statusBarStyle: "black" },
  icons: { icon: { url: `${ICON_DIR}/favicon-64.png`, type: "image/png", sizes: "64x64" }, apple: `${ICON_DIR}/apple-icon.png` },
};

// Impact pink lives in globals.css. A copy of the app with its own accent colour swaps it here.
const accentCss =
  ACCENT === "#ff2e88" && ACCENT_HI === "#ff5ca3"
    ? null
    : `:root{--pink:${ACCENT};--pink-hi:${ACCENT_HI};--pink-lite:${mix(ACCENT, "#ffffff", 0.3)};--pink-deep:${mix(ACCENT, "#000000", 0.55)};--pink-rgb:${ACCENT_RGB}}`;

export const viewport: Viewport = {
  themeColor: "#060607",
  viewportFit: "cover",
  // Stops iPhone Safari zooming in when a field is tapped. People can still pinch to zoom.
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable}`}>
      {accentCss ? (
        <head>
          <style>{accentCss}</style>
        </head>
      ) : null}
      <body>
        <div className="stage" aria-hidden="true" />
        <ViewportFix />
        {children}
      </body>
    </html>
  );
}
