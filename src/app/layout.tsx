import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";
import { PLAY_PACKAGE } from "@/lib/play";
import { ViewportFix } from "@/components/ViewportFix";
import { ScreenCheck } from "@/components/ScreenCheck";
import { accentCss } from "@/lib/brand";
import { getBrand } from "@/lib/brand-server";
import { BrandProvider } from "@/components/BrandProvider";

const display = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
});
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export async function generateMetadata(): Promise<Metadata> {
  const { BRAND_NAME, BRAND_SHORT, COACH_NAME, ICON_DIR } = await getBrand();
  return {
    title: BRAND_NAME,
    description: `Your training, nutrition and check-ins with ${COACH_NAME}, in one place.`,
    applicationName: BRAND_NAME,
    appleWebApp: { capable: true, title: BRAND_SHORT, statusBarStyle: "black" },
    icons: { icon: { url: `${ICON_DIR}/favicon-64.png`, type: "image/png", sizes: "64x64" }, apple: `${ICON_DIR}/apple-icon.png` },
  };
}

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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Impact pink lives in globals.css. A coach with their own accent colour swaps it here.
  const brand = await getBrand();
  const accent = accentCss(brand);
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PLAY_SCRIPT }} />
        {accent ? <style>{accent}</style> : null}
      </head>
      <body>
        <div className="stage" aria-hidden="true" />
        <ViewportFix />
        <BrandProvider brand={brand}>
          {children}
          <ScreenCheck />
        </BrandProvider>
      </body>
    </html>
  );
}
