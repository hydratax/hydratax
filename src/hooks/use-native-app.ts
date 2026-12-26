"use client";

import { useEffect, useState } from "react";
import { isNativeAppClient } from "@/lib/native-app";

/** False on the server and first paint, then true inside the iOS app. */
export function useNativeApp(): boolean {
  const [native, setNative] = useState(false);
  useEffect(() => {
    setNative(isNativeAppClient());
  }, []);
  return native;
}
