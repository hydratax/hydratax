"use client";

import { useEffect } from "react";
import { NATIVE_APP_UA_TOKEN } from "@/lib/native-app";

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
    };
  }
}

/**
 * Runs once on mount: if inside the native HydraTax iOS/Android app,
 * tags <html class="hydra-native-app"> and locks the viewport scale so
 * iOS WKWebView never auto-zooms or gets stuck zoomed on form inputs.
 */
export function NativeAppBootstrap() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hadPreviewCookie = document.cookie.includes("hydra_native_preview=1");
    if (params.get("native") === "1") {
      document.cookie = "hydra_native_preview=1; path=/; SameSite=Lax";
    } else if (params.get("native") === "0") {
      document.cookie = "hydra_native_preview=; path=/; max-age=0";
    }
    const capacitorNative = Boolean(window.Capacitor?.isNativePlatform?.());
    const isNative =
      navigator.userAgent.includes(NATIVE_APP_UA_TOKEN) ||
      capacitorNative ||
      document.cookie.includes("hydra_native_preview=1");
    if (!isNative) return;

    if ((capacitorNative || params.get("native") === "1") && !hadPreviewCookie) {
      document.cookie = "hydra_native_preview=1; path=/; SameSite=Lax";
      window.location.reload();
      return;
    }

    document.documentElement.classList.add("hydra-native-app");

    let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "viewport";
      document.head.appendChild(meta);
    }
    meta.content =
      "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";
  }, []);

  return null;
}
