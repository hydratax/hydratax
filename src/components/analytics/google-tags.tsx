import { ConsentManager } from "@/components/analytics/consent-manager";

/**
 * Google tags (GTM, GA4, Google Ads) — loaded only after visitor consent.
 * Set one of these in `.env.local` and Netlify:
 *   NEXT_PUBLIC_GTM_ID=GTM-XXXXXXX           (recommended)
 *   NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXX  (direct GA4, if not using GTM)
 *   NEXT_PUBLIC_GOOGLE_ADS_ID=AW-XXXXXXX     (optional)
 * If none are set, no tags load and no cookie banner is shown.
 */
export function GoogleTags() {
  const rawGtm = process.env.NEXT_PUBLIC_GTM_ID?.trim() ?? "";
  const rawGa = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() ?? "";
  const adsId = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim() ?? "";
  const clarityId =
    process.env.NEXT_PUBLIC_CLARITY_ID?.trim() || "zym2pjus5n";

  // Accept a GTM-... value placed in the GA variable too.
  const gtmId = rawGtm || (rawGa.toUpperCase().startsWith("GTM-") ? rawGa : "");
  const gaId = rawGa.toUpperCase().startsWith("GTM-") ? "" : rawGa;

  if (!gtmId && !gaId && !adsId && !clarityId) return null;

  return (
    <ConsentManager
      gtmId={gtmId}
      gaId={gaId}
      adsId={adsId}
      clarityId={clarityId}
    />
  );
}
