"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Marketing pages where the floating Book a demo button may appear.
 * Allowlist (not a denylist) so no desk/app page ever shows it.
 */
const MARKETING_PATHS = [
  "/",
  "/pricing",
  "/companies-house",
  "/contact",
  "/terms",
  "/privacy",
  "/legal",
  "/blog",
];

function isMarketingPath(pathname: string) {
  return MARKETING_PATHS.some(
    (p) => pathname === p || (p !== "/" && pathname.startsWith(`${p}/`)),
  );
}

/** Floating Book a demo — public marketing pages only; hidden when signed in. */
export function BookDemoFab() {
  const pathname = usePathname() || "/";
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/auth/session-status", {
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = (await res.json()) as { signedIn?: boolean };
        if (!cancelled) setSignedIn(Boolean(data.signedIn));
      } catch {
        if (!cancelled) setSignedIn(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const showOnPath = isMarketingPath(pathname);

  if (!showOnPath || signedIn === true || signedIn === null) return null;

  return (
    <Link
      href="/book-demo"
      className="fixed bottom-5 right-4 z-[90] inline-flex items-center gap-2 rounded-full border border-sea/30 bg-sea px-4 py-2.5 text-sm font-semibold text-white shadow-[0_12px_28px_-12px_rgba(15,118,110,0.65)] transition hover:bg-sea-deep md:bottom-6 md:right-6"
    >
      <span
        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-xs"
        aria-hidden
      >
        ▸
      </span>
      Book a demo
    </Link>
  );
}
