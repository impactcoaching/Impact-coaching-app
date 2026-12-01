import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";
import { PLAY_PACKAGE } from "@/lib/play";

const display = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
});
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Impact Coaching",
  description: "Your training, nutrition and check-ins with Adam, in one place.",
  applicationName: "Impact Coaching",
  appleWebApp: { capable: true, title: "Impact", statusBarStyle: "black" },
};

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
      </head>
      <body>
        <div className="stage" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
