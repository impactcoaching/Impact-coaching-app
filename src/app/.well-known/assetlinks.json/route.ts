import { PLAY_PACKAGE } from "@/lib/play";

// Digital Asset Links: tells Android that the Google Play app and impactcoachingapp.com belong together, so the app
// opens full screen with no browser address bar. ANDROID_CERT_FINGERPRINTS (Vercel) holds the SHA-256 fingerprints,
// comma separated: the "App signing key" from Play Console (Test and release > App integrity) and the upload key.
export const dynamic = "force-dynamic";

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_FINGERPRINTS ?? "")
    .split(/[\s,]+/)
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  const body = fingerprints.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: { namespace: "android_app", package_name: PLAY_PACKAGE, sha256_cert_fingerprints: fingerprints },
        },
      ]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
}
