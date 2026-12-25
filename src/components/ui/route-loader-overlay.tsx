"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { HydraLoader } from "@/components/ui/hydra-loader";

/**
 * Global navigation loader: ensures any internal page transition or full-page
 * reload immediately displays the animated HydraTax logo instead of a blank screen.
 */
export function RouteLoaderOverlay() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, setNavigating] = useState(false);

  // Clear loader as soon as the new route commits
  useEffect(() => {
    setNavigating(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    let safetyTimer: number | null = null;

    const armSafety = () => {
      if (safetyTimer) window.clearTimeout(safetyTimer);
      safetyTimer = window.setTimeout(() => setNavigating(false), 12_000);
    };

    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:")
      ) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        // Same page + query (only hash change) → no navigation loader
        if (
          dest.pathname === window.location.pathname &&
          dest.search === window.location.search
        ) {
          return;
        }
        setNavigating(true);
        armSafety();
      } catch {
        // ignore malformed href
      }
    };

    const onBeforeUnload = () => {
      setNavigating(true);
      armSafety();
    };

    const onPageShow = () => {
      setNavigating(false);
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      if (safetyTimer) window.clearTimeout(safetyTimer);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  if (!navigating) return null;
  return <HydraLoader fullscreen />;
}
