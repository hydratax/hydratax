"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

/** Footer / nav link — hidden when the visitor already has a session. */
export function BookDemoNavLink({
  className,
  children = "Book a demo",
}: {
  className?: string;
  children?: ReactNode;
}) {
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

  if (signedIn === true || signedIn === null) return null;

  return (
    <Link href="/book-demo" className={className}>
      {children}
    </Link>
  );
}
