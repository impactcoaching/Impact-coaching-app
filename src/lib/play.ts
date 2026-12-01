// The Google Play (Android) app. It is the website in a Chrome "Trusted Web Activity" shell, opened at /app?source=play.
// Google Play rules: an app on Play can't sell digital subscriptions or link to a payment page unless it uses Google's
// own billing. So inside the Play app we hide prices, Join/Start buttons and Stripe links (CSS classes in globals.css:
// .no-play hides, .play-only shows only there). People join on the website, then sign in on the app.
export const PLAY_PACKAGE = process.env.NEXT_PUBLIC_ANDROID_PACKAGE || "com.impactcoachingapp.app";
