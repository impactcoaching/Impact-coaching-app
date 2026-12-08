import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";
import { PLAY_PACKAGE } from "@/lib/play";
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

// Opened from the Google Play app? Mark the page before it paints so prices and buy buttons never flash up.
// The Play app opens /app?source=play, and Chrome also passes an android-app:// referrer on launch. The flag lives
// in this tab only (sessionStorage), so the same phone's Chrome browser still shows the normal website.
const PLAY_SCRIPT = `try{var s=sessionStorage,k="impact-store",q=new URLSearchParams(location.search);if(q.get("source")==="play"||document.referrer.indexOf("android-app://${PLAY_PACKAGE}")===0)s.setItem(k,"play");if(s.getItem(k)==="play")document.documentElement.setAttribute("data-store","play")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PLAY_SCRIPT }} />
        {accentCss ? <style>{accentCss}</style> : null}
      </head>
      <body>
        <div className="stage" aria-hidden="true" />
        <ViewportFix />
        {children}
      </body>
    </html>
  );
}
