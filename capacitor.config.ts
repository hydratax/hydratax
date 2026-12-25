import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor wraps the live HydraTax site in an iOS/Android WebView.
 * Points at production so Next.js SSR, auth, HMRC and Stripe keep working.
 *
 * Setup + App Store checklist: mobile/README.md
 */
const config: CapacitorConfig = {
  appId: "uk.hydratax.app",
  appName: "HydraTax",
  webDir: "public",
  server: {
    url: process.env.CAPACITOR_SERVER_URL || "https://hydratax.uk/app",
    cleartext: false,
    allowNavigation: [
      "hydratax.uk",
      "*.hydratax.uk",
      "hydratax-549.netlify.app",
      "*.netlify.app",
      "accounts.google.com",
      "*.supabase.co",
      "checkout.stripe.com",
      "*.stripe.com",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#0f766e",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0f766e",
    },
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
    scheme: "HydraTax",
    appendUserAgent: "HydraTaxApp/1.0",
    scrollEnabled: true,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
