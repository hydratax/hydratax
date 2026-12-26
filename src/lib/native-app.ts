/**
 * Detects whether the request / browser is running inside the native
 * HydraTax iOS/Android Capacitor app (which appends "HydraTaxApp/..." to the UA).
 */
export const NATIVE_APP_UA_TOKEN = "HydraTaxApp";

export function isNativeAppUserAgent(
  userAgent: string | null | undefined,
): boolean {
  if (!userAgent) return false;
  return userAgent.includes(NATIVE_APP_UA_TOKEN);
}

/** Server-side native shell: Capacitor user agent or the native preview cookie. */
export function isNativeAppRequest(
  userAgent: string | null | undefined,
  previewCookie: string | null | undefined,
): boolean {
  return isNativeAppUserAgent(userAgent) || previewCookie === "1";
}

/** Browser-side native shell, including the Capacitor bridge. */
export function isNativeAppClient(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (
    window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean };
    }
  ).Capacitor;
  return (
    isNativeAppUserAgent(window.navigator.userAgent) ||
    Boolean(cap?.isNativePlatform?.()) ||
    document.cookie.includes("hydra_native_preview=1")
  );
}

export const NATIVE_SUBSCRIBE_PATH = "/subscribe";

export function isNativePurchasePath(pathname: string): boolean {
  return (
    pathname === "/pricing" ||
    pathname.startsWith("/pricing/") ||
    pathname === "/checkout" ||
    pathname.startsWith("/checkout/") ||
    pathname === "/api/checkout" ||
    pathname.startsWith("/api/checkout/")
  );
}

/** Website checkout stays on Pricing. The iOS app buys through the App Store. */
export function planUpgradeHref(native: boolean, webHref: string): string {
  return native ? NATIVE_SUBSCRIBE_PATH : webHref;
}
