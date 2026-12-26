import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isProductionRuntime, isSupabaseConfigured } from "@/lib/env";
import { isClientUuid } from "@/lib/client-slug";
import { safeReturnPath } from "@/lib/auth-return";
import {
  isNativeAppRequest,
  isNativePurchasePath,
} from "@/lib/native-app";

const PUBLIC_PREFIXES = [
  "/",
  "/app",
  "/pricing",
  "/companies",
  "/company",
  "/companies-house",
  "/support",
  "/feature-requests",
  "/book-demo",
  "/contact",
  "/checkout",
  "/create-account",
  "/quick-signup",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/verify-2fa",
  "/secure-device",
  "/auth",
  "/api/auth",
  "/terms",
  "/privacy",
  "/legal",
  "/blog",
  // NOTE: /api/hmrc/callback is intentionally NOT public — the user returns from
  // HMRC with their session cookie (SameSite=Lax top-level GET) and the route
  // enforces its own session + signed-state checks.
  "/api/checkout",
  "/api/stripe/webhook",
  "/api/apple/notifications",
  "/api/pay",
  "/pay",
  "/api/cron",
  // Ops / bureau pack enqueue — Bearer CRON_SECRET inside the route (no desk UI).
  "/api/internal",
  "/api/unsubscribe",
  "/unsubscribe",
  "/api/companies-house",
  "/portal",
  "/forms",
  // Crawlers must reach these without auth (Search Console / Googlebot).
  "/sitemap.xml",
  "/robots.txt",
];

function isPublicPath(pathname: string) {
  if (pathname === "/") return true;
  // Nested Next.js sitemap shards: /company/sitemap.xml, /company/sitemap/0.xml
  if (
    pathname === "/sitemap.xml" ||
    pathname === "/robots.txt" ||
    pathname.endsWith("/sitemap.xml") ||
    /\/sitemap\/\d+\.xml$/.test(pathname)
  ) {
    return true;
  }
  return PUBLIC_PREFIXES.some(
    (p) => p !== "/" && (pathname === p || pathname.startsWith(`${p}/`)),
  );
}

function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie.name, cookie.value);
  });
}

/**
 * When the device is not trusted, re-stamp Supabase + desk policy cookies as
 * browser-session cookies on every hop. Client-side token refresh can otherwise
 * re-introduce a persistent Max-Age and keep the user signed in after restart.
 */
function enforceUntrustedSessionCookies(
  request: NextRequest,
  response: NextResponse,
) {
  const trusted = request.cookies.get("ht_device_trusted")?.value === "1";
  if (trusted) return;

  const attrs = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };

  for (const c of request.cookies.getAll()) {
    if (
      (c.name.startsWith("sb-") && !c.name.includes("code-verifier")) ||
      c.name === "ht_session_expires" ||
      c.name === "ht_device_trusted" ||
      c.name === "ht_mfa_ok"
    ) {
      if (c.value) response.cookies.set(c.name, c.value, attrs);
    }
  }
}

/**
 * Supabase sometimes returns the OAuth `code` to Site URL (e.g. /dashboard)
 * instead of /auth/callback. Catch that and hand off to the callback route.
 * Only intercept real PKCE codes — never our own `error=auth` flag (that loops).
 */
function oauthCodeHandoff(request: NextRequest): NextResponse | null {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === "/auth/callback" || pathname.startsWith("/api/")) {
    return null;
  }

  const code = searchParams.get("code");
  if (
    !code ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      code,
    )
  ) {
    return null;
  }

  // Already signed in — strip leftover oauth params instead of re-exchanging.
  const hasSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && !c.name.includes("code-verifier") && c.value.length > 10);
  if (hasSessionCookie) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("code");
    url.searchParams.delete("state");
    url.searchParams.delete("error");
    url.searchParams.delete("error_description");
    return NextResponse.redirect(url);
  }

  const url = request.nextUrl.clone();
  url.pathname = "/auth/callback";
  url.search = "";
  url.searchParams.set("code", code);

  // Never put oauth params into `next` or the used code will be replayed after success.
  const cleanSearch = new URLSearchParams(searchParams);
  cleanSearch.delete("code");
  cleanSearch.delete("state");
  cleanSearch.delete("error");
  cleanSearch.delete("error_description");
  const qs = cleanSearch.toString();

  const intentNext = request.cookies.get("ht_auth_next")?.value;
  const decodedIntent = intentNext
    ? (() => {
        try {
          return decodeURIComponent(intentNext);
        } catch {
          return null;
        }
      })()
    : null;
  // Same strict validation as every other redirect target (no //, \, control chars).
  const resumeFromIntent =
    decodedIntent && safeReturnPath(decodedIntent, "") ? decodedIntent : null;

  const resume =
    resumeFromIntent ??
    (pathname === "/" ||
    pathname === "/sign-in" ||
    pathname === "/create-account" ||
    pathname === "/quick-signup"
      ? "/dashboard"
      : safeReturnPath(qs ? `${pathname}?${qs}` : pathname));
  url.searchParams.set("next", resume);

  return NextResponse.redirect(url);
}

const DIRECTORY_BOT_RE =
  /bot|crawl|spider|slurp|scraper|fetch|http|python|curl|wget|go-http|java|axios|node-fetch|libwww|ahrefs|semrush|mj12|dotbot|bytespider|ccbot|gptbot|claudebot|anthropic|perplexity|amazonbot|meta-external|applebot|facebookexternalhit|bingpreview|yandex|baidu|duckduck|sogou|exabot|dataforseo|petalbot|headless/i;

function isDirectoryPath(pathname: string) {
  return (
    pathname === "/company" ||
    pathname.startsWith("/company/") ||
    pathname === "/companies" ||
    pathname.startsWith("/companies/") ||
    pathname === "/companies-house" ||
    pathname.startsWith("/companies-house/") ||
    pathname.startsWith("/api/companies-house/")
  );
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Hard-block bots/scrapers on the public company directory before SSR/API compute runs.
  if (isDirectoryPath(pathname)) {
    const ua = request.headers.get("user-agent") ?? "";
    if (!ua || DIRECTORY_BOT_RE.test(ua)) {
      return new NextResponse(null, {
        status: 403,
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    }
  }

  const handoff = oauthCodeHandoff(request);
  if (handoff) return handoff;

  // UK App Store rules: the native app must not open web checkout or pricing.
  if (
    isNativeAppRequest(
      request.headers.get("user-agent"),
      request.cookies.get("hydra_native_preview")?.value,
    ) &&
    isNativePurchasePath(pathname)
  ) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unavailable" }, { status: 404 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/subscribe";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // OAuth code exchange runs in /auth/callback — avoid middleware cookie churn first.
  if (pathname === "/auth/callback") {
    return NextResponse.next();
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  requestHeaders.set("x-search", request.nextUrl.search);

  // Public pages: skip Supabase round-trip (saves 5–20s locally on every navigation).
  if (isPublicPath(pathname)) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  // No auth cookies — redirect to sign-in without calling Supabase.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.value.length > 10);
  if (isSupabaseConfigured() && !hasAuthCookie && !pathname.startsWith("/api/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    const cleanSearch = new URLSearchParams(request.nextUrl.search);
    cleanSearch.delete("code");
    cleanSearch.delete("error");
    cleanSearch.delete("error_description");
    const qs = cleanSearch.toString();
    const returnTo = safeReturnPath(qs ? `${pathname}?${qs}` : pathname);
    url.searchParams.set("next", returnTo);
    return NextResponse.redirect(url);
  }

  // Desk session wall-clock expiry (10h ceiling untrusted / 7d trusted).
  // Untrusted auth cookies are also browser-session scoped (no Max-Age).
  if (!isPublicPath(pathname) && !pathname.startsWith("/api/")) {
    const { isSessionExpiryPast, SESSION_EXPIRES_COOKIE } = await import(
      "@/lib/session-policy"
    );
    const expires = request.cookies.get(SESSION_EXPIRES_COOKIE)?.value;
    if (isSessionExpiryPast(expires)) {
      const url = request.nextUrl.clone();
      url.pathname = "/sign-in";
      url.search = "";
      url.searchParams.set("next", safeReturnPath(pathname));
      url.searchParams.set("expired", "1");
      const redirectResponse = NextResponse.redirect(url);
      for (const c of request.cookies.getAll()) {
        if (
          c.name.startsWith("sb-") ||
          c.name.startsWith("ht_session") ||
          c.name.startsWith("ht_device") ||
          c.name.startsWith("ht_mfa")
        ) {
          redirectResponse.cookies.set(c.name, "", { path: "/", maxAge: 0 });
        }
      }
      return redirectResponse;
    }
  }

  // Password/OAuth done but OTP still outstanding — keep them on /verify-2fa.
  const mfaPending = request.cookies.get("ht_mfa_pending")?.value;
  if (
    mfaPending &&
    pathname !== "/verify-2fa" &&
    !pathname.startsWith("/verify-2fa/") &&
    !pathname.startsWith("/secure-device") &&
    !pathname.startsWith("/auth/") &&
    !pathname.startsWith("/api/") &&
    !isPublicPath(pathname)
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/verify-2fa";
    url.search = "";
    url.searchParams.set(
      "next",
      safeReturnPath(`${pathname}${request.nextUrl.search || ""}`),
    );
    return NextResponse.redirect(url);
  }

  // Local / demo: skip remote Supabase JWT refresh in middleware (pages still
  // call requireSession). Removes a 1–3s network hop on every navigation.
  // Never in production: MEMORY_STORE / DEMO_MODE must not be able to skip validation there.
  if (
    !isProductionRuntime() &&
    (process.env.NODE_ENV === "development" ||
      process.env.MEMORY_STORE === "true" ||
      process.env.DEMO_MODE === "true")
  ) {
    const localResponse = NextResponse.next({
      request: { headers: requestHeaders },
    });
    enforceUntrustedSessionCookies(request, localResponse);
    return localResponse;
  }

  // Refresh Supabase session cookies and validate JWT
  const { response, userId, rateLimited } = await updateSession(request);
  enforceUntrustedSessionCookies(request, response);

  // On an Auth rate limit we could not verify the JWT. Do NOT trust cookie
  // contents; just let the request through — every page/action re-verifies
  // via requireSession — instead of bouncing a possibly valid user to sign-in.
  if (
    isSupabaseConfigured() &&
    !isPublicPath(pathname) &&
    !pathname.startsWith("/api/") &&
    !userId &&
    !rateLimited
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    // Don't pass OAuth codes through the sign-in return URL
    const cleanSearch = new URLSearchParams(request.nextUrl.search);
    cleanSearch.delete("code");
    cleanSearch.delete("error");
    cleanSearch.delete("error_description");
    const qs = cleanSearch.toString();
    const returnTo = safeReturnPath(qs ? `${pathname}?${qs}` : pathname);
    url.searchParams.set("next", returnTo);
    const redirectResponse = NextResponse.redirect(url);
    copyCookies(response, redirectResponse);
    return redirectResponse;
  }

  // Canonical client URLs: /clients/<uuid>/… → /clients/<name-slug>/…
  const clientMatch = pathname.match(/^\/clients\/([^/]+)(\/.*)?$/);
  if (
    clientMatch &&
    isClientUuid(clientMatch[1]) &&
    process.env.NODE_ENV === "production"
  ) {
    try {
      const slugRes = await fetch(
        new URL(`/api/internal/client-slug/${clientMatch[1]}`, request.url),
        { headers: { cookie: request.headers.get("cookie") ?? "" } },
      );
      if (slugRes.ok) {
        const { slug } = (await slugRes.json()) as { slug: string };
        const url = request.nextUrl.clone();
        url.pathname = `/clients/${slug}${clientMatch[2] ?? ""}`;
        const redirectResponse = NextResponse.redirect(url, 308);
        copyCookies(response, redirectResponse);
        return redirectResponse;
      }
    } catch {
      // page loader resolves or 404s
    }
  }

  return response;
}

export const config = {
  matcher: [
    // Skip static assets AND xml metadata routes (sitemap/robots) so crawlers
    // never hit the auth gate.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|xml)).*)",
    "/(api|trpc)(.*)",
  ],
};
