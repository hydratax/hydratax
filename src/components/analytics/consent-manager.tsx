"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Paths that contain authenticated client/taxpayer names, tokens, or PII in URLs
 * or titles. Marketing/analytics tags (GTM/GA4/Ads) must NEVER execute here so
 * personal client data is never leaked to third-party analytics processors.
 */
const PRIVATE_ANALYTICS_PREFIXES = [
  "/dashboard",
  "/clients",
  "/self-assessment",
  "/payroll",
  "/vat",
  "/corporation-tax",
  "/invoices",
  "/tasks",
  "/chat",
  "/app",
  "/settings",
  "/admin",
  "/company-secretarial",
  "/portal",
  "/forms",
  "/pay",
  "/verify-2fa",
  "/secure-device",
  "/sign-in",
  "/reset-password",
  "/forgot-password",
  "/auth",
];

function isPrivateAnalyticsRoute(pathname: string | null): boolean {
  if (!pathname) return true;
  return PRIVATE_ANALYTICS_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * Cookie consent for Google tags (UK PECR reg 6 / UK GDPR).
 *
 * - Google Consent Mode v2 defaults are set to "denied" before anything loads.
 * - No Google script is downloaded or run until the visitor clicks "Accept all".
 * - "Reject all" keeps Google tags off. The choice is remembered in localStorage
 *   (strictly necessary: it only stores the choice itself).
 * - Visitors can reopen the banner from the footer "Cookie settings" button.
 */

export const COOKIE_CONSENT_KEY = "hydratax:cookie-consent:v1";
export const COOKIE_SETTINGS_EVENT = "hydratax:open-cookie-settings";

type ConsentChoice = "granted" | "denied";

type TagIds = {
  gtmId: string;
  gaId: string;
  adsId: string;
  clarityId?: string;
};

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[][] };
  }
}

let tagsLoaded = false;
let clarityLoaded = false;

function readStoredChoice(): ConsentChoice | null {
  try {
    const v = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

function storeChoice(choice: ConsentChoice) {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
  } catch {
    /* storage blocked — banner will simply show again next visit */
  }
}

function ensureGtag() {
  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag() {
      // Google requires the Arguments object, not an array.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer.push(arguments);
    };
  }
}

function setConsent(state: ConsentChoice) {
  ensureGtag();
  const value = state === "granted" ? "granted" : "denied";
  window.gtag!("consent", "update", {
    analytics_storage: value,
    ad_storage: value,
    ad_user_data: value,
    ad_personalization: value,
  });
}

function appendScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function loadClarity(clarityId?: string) {
  if (!clarityId || clarityLoaded) return;
  clarityLoaded = true;
  window.clarity =
    window.clarity ||
    function clarity(...args: unknown[]) {
      (window.clarity!.q = window.clarity!.q || []).push(args);
    };
  appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(clarityId)}`);
}

function loadTags({ gtmId, gaId, adsId, clarityId }: TagIds) {
  loadClarity(clarityId);
  if (tagsLoaded) return;
  ensureGtag();
  if (gtmId) {
    tagsLoaded = true;
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    appendScript(
      `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`,
    );
    return;
  }
  const primary = gaId || adsId;
  if (!primary) return;
  tagsLoaded = true;
  window.gtag!("js", new Date());
  if (gaId) window.gtag!("config", gaId);
  if (adsId) window.gtag!("config", adsId);
  appendScript(
    `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(primary)}`,
  );
}

export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={
        className ?? "cursor-pointer bg-transparent p-0 hover:text-sea"
      }
      onClick={() => window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT))}
    >
      Cookie settings
    </button>
  );
}

export function ConsentManager(props: TagIds) {
  const { gtmId, gaId, adsId, clarityId } = props;
  const pathname = usePathname();
  const isPrivateRoute = isPrivateAnalyticsRoute(pathname);
  const [ready, setReady] = useState(false);
  const [choice, setChoice] = useState<ConsentChoice | null>(null);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    // Never load or fire third-party marketing/analytics scripts on authenticated
    // client desks, portals, or auth screens (prevents leaking client names in URLs/titles).
    if (isPrivateRoute) {
      if (typeof window !== "undefined" && window.gtag) {
        setConsent("denied");
      }
      return;
    }

    // 1. Deny by default before any Google code can run.
    ensureGtag();
    window.gtag!("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      wait_for_update: 500,
    });

    // 2. Respect an earlier choice.
    const stored = readStoredChoice();
    setChoice(stored);
    setReady(true);
    if (stored === "granted") {
      setConsent("granted");
      loadTags({ gtmId, gaId, adsId, clarityId });
    }

    // 3. Footer link reopens the banner.
    const onOpen = () => setReopened(true);
    window.addEventListener(COOKIE_SETTINGS_EVENT, onOpen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, onOpen);
  }, [gtmId, gaId, adsId, clarityId, isPrivateRoute]);

  function decide(next: ConsentChoice) {
    storeChoice(next);
    setChoice(next);
    setReopened(false);
    if (next === "granted" && !isPrivateRoute) {
      setConsent("granted");
      loadTags({ gtmId, gaId, adsId, clarityId });
    } else {
      setConsent("denied");
    }
  }

  const showBanner = !isPrivateRoute && ready && (choice === null || reopened);
  if (!showBanner) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Cookie consent"
      style={{
        position: "fixed",
        left: "12px",
        right: "12px",
        bottom: "16px",
        zIndex: 9000,
        marginLeft: "auto",
        marginRight: "auto",
      }}
      className="max-w-2xl rounded-3xl border border-sea/25 bg-white p-5 shadow-[0_24px_48px_-16px_rgba(15,118,110,0.35)] sm:p-6"
    >
      {reopened && choice !== null ? (
        <button
          type="button"
          aria-label="Close"
          onClick={() => setReopened(false)}
          className="absolute right-4 top-3 text-xl leading-none text-ink-soft hover:text-ink"
        >
          ×
        </button>
      ) : null}
      <p className="text-base font-bold text-ink">We value your privacy</p>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        We use essential cookies to keep you signed in and secure. With your
        permission we also use Google analytics cookies to understand how the
        site is used and to improve it. You can change your choice at any time
        using <span className="font-semibold text-ink">Cookie settings</span> in
        the footer. See our{" "}
        <Link href="/legal/cookies" className="font-semibold text-sea underline-offset-2 hover:underline">
          cookie notice
        </Link>
        .
      </p>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => decide("denied")}
          className="btn btn-secondary text-sm"
        >
          Reject all
        </button>
        <button
          type="button"
          onClick={() => decide("granted")}
          className="btn btn-primary text-sm"
        >
          Accept all
        </button>
      </div>
    </div>
  );
}
