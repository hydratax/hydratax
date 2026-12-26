"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PendingLink } from "@/components/pending-link";

/**
 * Public header auth links — show desk link when signed in instead of always Sign in.
 * Prefer server `signedIn` when provided. Client probe hits a cookie-aware API and
 * must never construct a browser Supabase client (auto-refresh can sign the desk out).
 */
export function PublicAuthLinks({
  signInClass,
  signUpClass,
  deskClass,
  dark = false,
  signedIn: signedInProp,
  deskOnly = false,
}: {
  signInClass: string;
  signUpClass: string;
  deskClass?: string;
  dark?: boolean;
  /** Server-known session — skip client probe when set. */
  signedIn?: boolean | null;
  /** Mobile header: render only the signed-in Open desk button. */
  deskOnly?: boolean;
}) {
  const [signedIn, setSignedIn] = useState<boolean | null>(
    typeof signedInProp === "boolean" ? signedInProp : null,
  );

  useEffect(() => {
    if (typeof signedInProp === "boolean") {
      setSignedIn(signedInProp);
      return;
    }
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
  }, [signedInProp]);

  if (signedIn === null) {
    if (deskOnly) return null;
    return (
      <span
        className={`inline-block h-9 w-20 animate-pulse rounded-lg ${
          dark ? "bg-white/15" : "bg-sand"
        }`}
        aria-hidden
      />
    );
  }

  if (deskOnly && !signedIn) return null;

  if (signedIn) {
    return (
      <PendingLink
        href="/dashboard"
        className={deskClass ?? signUpClass}
        pendingLabel="Opening desk…"
      >
        Open desk
      </PendingLink>
    );
  }

  return (
    <>
      <PendingLink href="/sign-in" className={signInClass} pendingLabel="Opening…">
        Sign in
      </PendingLink>
      <Link href="/create-account" className={signUpClass}>
        Sign up
      </Link>
    </>
  );
}
