# Google Play app

The Play app is the website in a Chrome Trusted Web Activity (TWA) shell. Nothing to rebuild when the website changes.

- Package name: `com.impactcoachingapp.app` (override with `NEXT_PUBLIC_ANDROID_PACKAGE` only if Play Console ever needs another).
- Start URL: `/app?source=play`. That flag (plus Chrome's `android-app://` referrer) turns on Play mode for that tab only,
  see `src/lib/play.ts` and the inline script in `src/app/layout.tsx`.
- Play mode hides prices, Join/Start, Stripe and "See coaching" links (`.no-play`) and shows plain-text notes (`PlayNote`,
  `.play-only`). Google Play only allows a sign-in ("consumption-only") app to skip Google billing, and no links to buy.
  **Any new price, buy button or link to a payment page must get `className="no-play"`.**
- Account deletion (Play requirement): `/app/delete-account` (in app, sends Adam a support request) and the public page
  `/delete-account` (Play Console's deletion URL).
- `/.well-known/assetlinks.json` is built from `ANDROID_CERT_FINGERPRINTS` in Vercel (comma separated SHA-256s: the Play
  "App signing key" and the upload key). Empty until set, so the app shows a small browser bar until then. Redeploy after changing it.

## Making the Android file (PWABuilder)

1. Go to pwabuilder.com, enter `https://impactcoachingapp.com`, Start, then Package for stores > Android > Generate package.
2. Fill in (All settings):

| Setting | Value |
| --- | --- |
| Package ID | com.impactcoachingapp.app |
| App name / Short name | Impact Coaching / Impact |
| App version / Version code | 1.0.0 / 1 (go up by one for every new upload) |
| Host | impactcoachingapp.com |
| Start URL | /app?source=play |
| Theme colour, Background colour, Nav bar colour | #060607 |
| Display mode | Standalone |
| Orientation | Portrait |
| Icon URL | https://impactcoachingapp.com/icons/icon-512.png |
| Maskable icon URL | https://impactcoachingapp.com/icons/maskable-512.png |
| Notification delegation | On (for push notifications later) |
| Location delegation | Off |
| Google Play billing | Off |
| Fallback behaviour | Custom Tabs |
| Signing key | Create new. Your name, "Impact Coaching", country. Pick strong passwords and save them in a password manager. |

3. Download the zip. Inside: the `.aab` file (upload this to Play Console), an `.apk` (to try on your own Android phone),
   `signing.keystore` and `signing-key-info.txt`. **Keep the keystore and passwords safe** (e.g. Google Drive plus a
   password manager). Every future update must be signed with it. If it is lost, Google can reset it (Play App Signing), but it takes days.
4. In Vercel, add `ANDROID_CERT_FINGERPRINTS` = the SHA-256 from `signing-key-info.txt`, a comma, then the
   "App signing key certificate" SHA-256 from Play Console (Test and release > App integrity). Redeploy.
   Check https://impactcoachingapp.com/.well-known/assetlinks.json shows both.
