"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { FreeTrialBanner } from "@/components/free-trial-banner";
import {
  isJan2027PromoActive,
  NewYearSaBanner,
} from "@/components/marketing/new-year-sa-banner";
import { PublicAuthLinks } from "@/components/public-auth-links";
import { useNativeApp } from "@/hooks/use-native-app";

const SERVICES = [
  { label: "Self Assessment", href: "/self-assessment-tax-return" },
  { label: "MTD VAT", href: "/pricing#vat" },
  { label: "Corporation Tax", href: "/pricing#ct600" },
  { label: "Companies House", href: "/companies-house" },
  { label: "Companies directory", href: "/companies" },
  { label: "Confirmation Statement", href: "/companies-house/confirmation-statement" },
  { label: "Annual accounts", href: "/companies-house/accounts-ixbrl" },
  { label: "PAYE / RTI", href: "/pricing#payroll" },
] as const;

const NAV_LINKS = [
  { href: "/pricing", label: "Pricing" },
] as const;

/**
 * Shared public header: Services dropdown · Pricing · Sign in · Sign up.
 * Mobile: hamburger for services. Signed-in visitors also see Open desk in the bar.
 */
export function SiteHeader({
  dark = false,
  /** @deprecated Kept for call-site compatibility — header is always fixed. */
  overlay: _overlay = false,
  signedIn = null,
}: {
  /** Dark colour scheme (rare). Header stays fixed either way. */
  dark?: boolean;
  /** @deprecated Ignored — public header is always fixed solid chrome. */
  overlay?: boolean;
  /** Server session — keeps “Open desk” correct without a browser auth refresh. */
  signedIn?: boolean | null;
}) {
  const [servicesOpen, setServicesOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [headerOffset, setHeaderOffset] = useState(112);
  const nativeApp = useNativeApp();
  const navLinks = nativeApp ? [] : NAV_LINKS;
  const serviceLinks = nativeApp
    ? SERVICES.filter((item) => !item.href.startsWith("/pricing"))
    : SERVICES;
  const servicesRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  void _overlay;

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!servicesRef.current?.contains(e.target as Node)) {
        setServicesOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setServicesOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  // Keep fixed chrome height in sync so page content never slides under the bar.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const sync = () => setHeaderOffset(Math.ceil(el.getBoundingClientRect().height));
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mobileOpen, dark]);

  // Always fixed + solid so the nav never disappears into a hero or under forms.
  const shell = dark
    ? "fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-sea-deep"
    : "fixed inset-x-0 top-0 z-50 border-b border-line/70 bg-white";

  const navRow = dark ? "bg-sea-deep" : "bg-white";

  const brand = dark ? "text-white" : "text-ink";
  const navMuted = dark
    ? "text-white/80 hover:text-white"
    : "text-ink-soft hover:text-ink";
  const signIn = dark ? "btn btn-ghost-light text-sm" : "btn btn-secondary text-sm";
  const signUp = dark ? "btn btn-light text-sm" : "btn btn-primary text-sm";
  const menuBtn = dark
    ? "inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/25 text-white"
    : "inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-white text-ink";

  function closeMobile() {
    setMobileOpen(false);
    setServicesOpen(false);
  }

  return (
    <>
    <header ref={headerRef} className={shell}>
      {isJan2027PromoActive() ? (
        <NewYearSaBanner />
      ) : (
        <FreeTrialBanner dark={dark} />
      )}
      <div className={navRow}>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-6 md:py-4">
        <Link href="/" className="inline-flex min-w-0 items-center gap-2.5" onClick={closeMobile}>
          <span
            className={
              dark
                ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/95 p-1.5 shadow-sm sm:h-10 sm:w-10"
                : "shrink-0"
            }
          >
            <Image
              src="/brand/logo.png"
              alt="HydraTax"
              width={dark ? 28 : 32}
              height={dark ? 28 : 32}
              priority
              className="object-contain"
            />
          </span>
          <span className={`display truncate text-lg font-semibold sm:text-xl ${brand}`}>
            HydraTax
          </span>
        </Link>

        {/* Desktop nav */}
        <nav
          className={`hidden flex-1 flex-wrap items-center justify-end gap-x-5 text-sm font-semibold lg:flex ${navMuted}`}
        >
          <div className="relative" ref={servicesRef}>
            <button
              type="button"
              data-tour="nav-services"
              className={`${navMuted} inline-flex items-center gap-1`}
              aria-expanded={servicesOpen}
              aria-haspopup="menu"
              onClick={() => setServicesOpen((v) => !v)}
            >
              Services
              <span className="text-[0.65rem] opacity-70" aria-hidden>
                ▾
              </span>
            </button>
            {servicesOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full z-40 min-w-[220px] pt-2"
              >
                <div className="rounded-lg border border-line bg-white py-2 shadow-lg">
                  {serviceLinks.map((p) => (
                    <Link
                      key={p.label}
                      href={p.href}
                      role="menuitem"
                      className="block px-4 py-2 text-ink-soft hover:bg-sand hover:text-ink"
                      onClick={() => setServicesOpen(false)}
                    >
                      {p.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {navLinks.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              data-tour={l.href === "/pricing" ? "nav-pricing" : undefined}
              className={navMuted}
            >
              {l.label}
            </Link>
          ))}

          <PublicAuthLinks
            signInClass={signIn}
            signUpClass={signUp}
            dark={dark}
            signedIn={signedIn}
          />
        </nav>

        <div className="flex items-center gap-2 lg:hidden">
          <PublicAuthLinks
            signInClass={signIn}
            signUpClass={`${signUp} px-3`}
            deskClass={`${signUp} px-3`}
            dark={dark}
            signedIn={signedIn}
            deskOnly
          />
          <button
            type="button"
            className={menuBtn}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? (
              <span className="text-2xl leading-none" aria-hidden>
                ×
              </span>
            ) : (
              <span className="flex flex-col gap-1.5" aria-hidden>
                <span className="block h-0.5 w-5 bg-current" />
                <span className="block h-0.5 w-5 bg-current" />
                <span className="block h-0.5 w-5 bg-current" />
              </span>
            )}
          </button>
        </div>
      </div>
      </div>

      {mobileOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-ink/40 lg:hidden"
            aria-label="Close menu"
            onClick={closeMobile}
          />
          <div
            id="mobile-nav"
            className={
              dark
                ? "relative z-50 w-full max-h-[min(85dvh,calc(100dvh-5.5rem))] overflow-y-auto overscroll-contain border-t border-white/15 bg-sea-deep px-4 py-4 pb-8 lg:hidden"
                : "relative z-50 w-full max-h-[min(85dvh,calc(100dvh-5.5rem))] overflow-y-auto overscroll-contain border-t border-line bg-white px-4 py-4 pb-8 shadow-lg lg:hidden"
            }
          >
            <nav className="mx-auto flex w-full max-w-6xl flex-col gap-0.5 text-base font-semibold">
              <p
                className={`px-3 pb-2 pt-1 text-xs font-bold uppercase tracking-[0.14em] ${
                  dark ? "text-white/55" : "text-ink-soft"
                }`}
              >
                Services
              </p>
              {serviceLinks.map((p) => (
                <Link
                  key={p.label}
                  href={p.href}
                  className={`rounded-lg px-3 py-3 ${
                    dark
                      ? "text-white hover:bg-white/10"
                      : "text-ink hover:bg-sand"
                  }`}
                  onClick={closeMobile}
                >
                  {p.label}
                </Link>
              ))}
              <div
                className={`my-2 border-t ${dark ? "border-white/15" : "border-line"}`}
              />
              {navLinks.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`rounded-lg px-3 py-3 ${
                    dark
                      ? "text-white hover:bg-white/10"
                      : "text-ink hover:bg-sand"
                  }`}
                  onClick={closeMobile}
                >
                  {l.label}
                </Link>
              ))}
              <div className="mt-4 flex flex-col gap-2.5 pb-2">
                <PublicAuthLinks
                  signInClass={`${signIn} w-full justify-center`}
                  signUpClass={`${signUp} w-full justify-center`}
                  deskClass={`${signUp} w-full justify-center`}
                  dark={dark}
                  signedIn={signedIn}
                />
              </div>
            </nav>
          </div>
        </>
      ) : null}
    </header>
    <div
      aria-hidden
      className="shrink-0"
      style={{ height: headerOffset }}
    />
    </>
  );
}
