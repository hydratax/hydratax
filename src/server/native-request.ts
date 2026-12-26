import { cookies, headers } from "next/headers";
import { isNativeAppRequest } from "@/lib/native-app";

export async function isNativeAppServerRequest(): Promise<boolean> {
  const [hdrs, cookieStore] = await Promise.all([headers(), cookies()]);
  return isNativeAppRequest(
    hdrs.get("user-agent"),
    cookieStore.get("hydra_native_preview")?.value,
  );
}
