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
