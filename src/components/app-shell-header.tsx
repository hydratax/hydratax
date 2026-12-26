"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { signOutSupabase } from "@/server/actions/auth";
import { RaiseTicketButton } from "@/components/support/raise-ticket-button";
import { ExitPresentationDemoButton } from "@/components/exit-presentation-demo-button";

type NavItem = { href: string; label: string };
type ServiceNavItem =
  | NavItem
  | { label: string; children: NavItem[] };

function isServiceGroup(
  item: ServiceNavItem,
): item is { label: string; children: NavItem[] } {
  return "children" in item && Array.isArray(item.children);
}

/**
 * Practice desk header — desktop links + account menu;
 * mobile uses a hamburger for Services / nav / account actions.
 */
export function AppShellHeader({
  serviceItems,
  links,
  accessBadge,
  userEmail,
  canManageTeam,
  canViewLogs,
  singleUser = false,
  platformAdmin = false,
  presentationDemo = false,
  unreadTasksCount = 0,
}: {
  serviceItems: ServiceNavItem[];
  links: NavItem[];
  accessBadge?: string | null;
  userEmail?: string | null;
  canManageTeam?: boolean;
  canViewLogs?: boolean;
  /** Single-module individual filer — hide practice-only settings & Tasks. */
  singleUser?: boolean;
  /** ADMIN_EMAIL — Sales demo + Admin under account menu only */
  platformAdmin?: boolean;
  /** Sales demo isolation active — show Exit */
  presentationDemo?: boolean;
  /** Unread task assignments, task comments, and team chat DMs. */
  unreadTasksCount?: number;
}) {
  const [servicesOpen, setServicesOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const servicesRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();

  const settingsItems: NavItem[] = singleUser
    ? []
    : [
        { href: "/settings/letterhead", label: "Practice branding" },
        { href: "/settings/channels", label: "Channels" },
        { href: "/settings/password-protection", label: "Password protection" },
        ...(canViewLogs ? [{ href: "/settings/logs", label: "Logs" }] : []),
        ...(canManageTeam
          ? [{ href: "/settings/team", label: "Team & roles" }]
          : []),
      ];

  const initials = (userEmail ?? "U")
    .split("@")[0]
    .split(/[.\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "U";

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!servicesRef.current?.contains(e.target as Node)) {
        setServicesOpen(false);
      }
      if (!accountRef.current?.contains(e.target as Node)) {
        setAccountOpen(false);
        setSettingsOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setServicesOpen(false);
        setAccountOpen(false);
        setSettingsOpen(false);
        setMobileSettingsOpen(false);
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

  function closeMobile() {
    setMobileOpen(false);
    setServicesOpen(false);
    setAccountOpen(false);
    setSettingsOpen(false);
    setMobileSettingsOpen(false);
  }

  function signOut() {
    closeMobile();
    start(async () => {
      await signOutSupabase();
    });
  }

  return (
    <header
      className={
        mobileOpen
          ? "fixed inset-x-0 top-0 z-50 border-b border-line/80 bg-white shadow-md md:sticky"
          : "fixed inset-x-0 top-0 z-40 border-b border-line/80 bg-white/95 backdrop-blur-md md:sticky"
      }
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:h-auto md:px-6 md:py-3">
        <Link
          href="/dashboard"
          className="inline-flex min-w-0 shrink-0 items-center gap-2.5"
          onClick={closeMobile}
        >
          <Image
            src="/brand/logo.png"
            alt="HydraTax"
            width={32}
            height={32}
            className="object-contain"
            priority
          />
          <span className="display truncate text-lg font-semibold text-ink sm:text-xl">
            HydraTax
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden flex-1 flex-wrap items-center justify-end gap-x-3 gap-y-2 text-sm font-semibold text-ink-soft md:flex sm:gap-x-5">
          {serviceItems.length > 0 && (
            <div className="relative" ref={servicesRef} data-tour="app-services">
              <button
                type="button"
                className="inline-flex items-center gap-1 text-ink-soft hover:text-ink"
                aria-expanded={servicesOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setServicesOpen((v) => !v);
                  setAccountOpen(false);
                }}
              >
                Services
                <span className="text-[0.65rem] opacity-70" aria-hidden>
                  ▾
                </span>
              </button>
              {servicesOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-40 min-w-[220px] pt-2 sm:left-0 sm:right-auto"
                >
                  <div className="rounded-lg border border-line bg-white py-2 shadow-lg">
                    {serviceItems.map((item) =>
                      isServiceGroup(item) ? (
                        <details
                          key={item.label}
                          className="group border-t border-line first:border-t-0"
                        >
                          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2 text-ink-soft hover:bg-sand hover:text-ink marker:content-none [&::-webkit-details-marker]:hidden">
                            <span>{item.label}</span>
                            <span className="text-[0.65rem] opacity-70" aria-hidden>
                              ▾
                            </span>
                          </summary>
                          <div className="pb-1">
                            {item.children.map((child) => (
                              <Link
                                key={child.href}
                                href={child.href}
                                role="menuitem"
                                className="block px-6 py-2 text-sm text-ink-soft hover:bg-sand hover:text-ink"
                                onClick={() => setServicesOpen(false)}
                              >
                                {child.label}
                              </Link>
                            ))}
                          </div>
                        </details>
                      ) : (
                        <Link
                          key={item.href}
                          href={item.href}
                          role="menuitem"
                          className="block px-4 py-2 text-ink-soft hover:bg-sand hover:text-ink"
                          onClick={() => setServicesOpen(false)}
                        >
                          {item.label}
                        </Link>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-ink-soft hover:text-ink"
            >
              {item.label}
            </Link>
          ))}

          {!singleUser ? (
            <Link
              href="/tasks"
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-sea hover:text-sea"
            >
              <span>Tasks</span>
              {unreadTasksCount > 0 ? (
                <span
                  aria-label={`${unreadTasksCount} unread`}
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white shadow-xs"
                >
                  {unreadTasksCount > 99 ? "99+" : unreadTasksCount}
                </span>
              ) : null}
            </Link>
          ) : null}

          <RaiseTicketButton userEmail={userEmail} />

          {accessBadge ? (
            <span className="badge badge-muted">{accessBadge}</span>
          ) : null}

          <div className="relative" ref={accountRef} data-tour="app-account">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-sand text-xs font-bold text-ink hover:border-sea hover:text-sea"
              aria-label="Account menu"
              aria-expanded={accountOpen}
              aria-haspopup="menu"
              onClick={() => {
                setAccountOpen((v) => !v);
                setServicesOpen(false);
                setSettingsOpen(false);
              }}
            >
              {initials}
            </button>
            {accountOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-40 min-w-[220px] pt-2"
              >
                <div className="rounded-lg border border-line bg-white py-2 shadow-lg">
                  {userEmail ? (
                    <p className="truncate border-b border-line px-4 py-2 text-xs text-ink-soft">
                      {userEmail}
                    </p>
                  ) : null}
                  <Link
                    href="/settings/account"
                    role="menuitem"
                    className="block px-4 py-2 text-ink-soft hover:bg-sand hover:text-ink"
                    onClick={() => {
                      setAccountOpen(false);
                      setSettingsOpen(false);
                    }}
                  >
                    Account
                  </Link>
                  {platformAdmin ? (
                    <>
                      {presentationDemo ? (
                        <ExitPresentationDemoButton
                          className="block w-full px-4 py-2 text-left text-ink-soft hover:bg-sand hover:text-ink"
                          onDone={() => {
                            setAccountOpen(false);
                            setSettingsOpen(false);
                          }}
                        />
                      ) : (
                        <Link
                          href="/sales-demo"
                          role="menuitem"
                          className="block px-4 py-2 text-ink-soft hover:bg-sand hover:text-ink"
                          onClick={() => {
                            setAccountOpen(false);
                            setSettingsOpen(false);
                          }}
                        >
                          Sales demo
                        </Link>
                      )}
                      <Link
                        href="/admin"
                        role="menuitem"
                        className="block px-4 py-2 text-ink-soft hover:bg-sand hover:text-ink"
                        onClick={() => {
                          setAccountOpen(false);
                          setSettingsOpen(false);
                        }}
                      >
                        Admin
                      </Link>
                    </>
                  ) : null}
                  {settingsItems.length > 0 ? (
                    <div className="relative">
                      <button
                        type="button"
                        role="menuitem"
                        aria-expanded={settingsOpen}
                        aria-haspopup="menu"
                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-ink-soft hover:bg-sand hover:text-ink"
                        onClick={() => setSettingsOpen((v) => !v)}
                      >
                        <span className="flex-1">Settings</span>
                        <span className="text-[0.65rem] opacity-70" aria-hidden>
                          {settingsOpen ? "▾" : "›"}
                        </span>
                      </button>
                      {settingsOpen ? (
                        <div
                          role="menu"
                          className="border-t border-line bg-sand/40 py-1"
                        >
                          {settingsItems.map((item) => (
                            <Link
                              key={item.href}
                              href={item.href}
                              role="menuitem"
                              className={
                                item.label === "Logs"
                                  ? "flex items-center gap-2 px-4 py-2 pl-7 text-ink-soft hover:bg-sand hover:text-ink"
                                  : "block px-4 py-2 pl-7 text-ink-soft hover:bg-sand hover:text-ink"
                              }
                              onClick={() => {
                                setAccountOpen(false);
                                setSettingsOpen(false);
                              }}
                            >
                              {item.label === "Logs" ? (
                                <>
                                  <svg
                                    className="h-4 w-4 shrink-0 text-ink-soft"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    aria-hidden
                                  >
                                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                    <path d="M14 2v6h6" />
                                    <path d="M8 13h8M8 17h6" />
                                  </svg>
                                  <span className="flex-1">Logs</span>
                                </>
                              ) : (
                                item.label
                              )}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={pending}
                    className="block w-full px-4 py-2 text-left text-ink-soft hover:bg-sand hover:text-ink disabled:opacity-60"
                    onClick={signOut}
                  >
                    {pending ? "Signing out…" : "Sign out"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Mobile: avatar + hamburger */}
        <div className="flex items-center gap-2 md:hidden">
          {accessBadge ? (
            <span className="badge badge-muted max-w-[7rem] truncate">
              {accessBadge}
            </span>
          ) : null}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink"
            aria-expanded={mobileOpen}
            aria-controls="app-mobile-nav"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? (
              <span className="text-lg leading-none" aria-hidden>
                ×
              </span>
            ) : (
              <span className="flex flex-col gap-1.5" aria-hidden>
                <span className="block h-0.5 w-4 bg-current" />
                <span className="block h-0.5 w-4 bg-current" />
                <span className="block h-0.5 w-4 bg-current" />
              </span>
            )}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-ink/40 md:hidden"
            aria-label="Close menu"
            onClick={closeMobile}
          />
          <div
            id="app-mobile-nav"
            className="relative z-50 w-full max-h-[min(85dvh,calc(100dvh-5rem))] overflow-y-auto overscroll-contain border-t border-line bg-white px-4 py-4 pb-8 shadow-lg md:hidden"
          >
            <nav className="flex flex-col gap-0.5 text-base font-semibold">
              {userEmail ? (
                <p className="truncate px-3 pb-2 text-xs text-ink-soft">
                  {userEmail}
                </p>
              ) : null}

              {serviceItems.length > 0 ? (
                <>
                  <p className="px-3 pb-2 pt-1 text-xs font-bold uppercase tracking-[0.14em] text-ink-soft">
                    Services
                  </p>
                  {serviceItems.map((item) =>
                    isServiceGroup(item) ? (
                      <details
                        key={item.label}
                        className="rounded-lg px-1 py-1"
                      >
                        <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-2 py-3 text-ink hover:bg-sand marker:content-none [&::-webkit-details-marker]:hidden">
                          <span>{item.label}</span>
                          <span className="text-xs text-ink-soft" aria-hidden>
                            ▾
                          </span>
                        </summary>
                        <div className="pb-1 pl-2">
                          {item.children.map((child) => (
                            <Link
                              key={child.href}
                              href={child.href}
                              className="block rounded-lg px-3 py-2.5 text-sm text-ink-soft hover:bg-sand hover:text-ink"
                              onClick={closeMobile}
                            >
                              {child.label}
                            </Link>
                          ))}
                        </div>
                      </details>
                    ) : (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="rounded-lg px-3 py-3 text-ink hover:bg-sand"
                        onClick={closeMobile}
                      >
                        {item.label}
                      </Link>
                    ),
                  )}
                  <div className="my-2 border-t border-line" />
                </>
              ) : null}

              {links.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-3 py-3 text-ink hover:bg-sand"
                  onClick={closeMobile}
                >
                  {item.label}
                </Link>
              ))}

              <div className="my-2 border-t border-line" />

              <RaiseTicketButton variant="menu" userEmail={userEmail} />

              <Link
                href="/settings/account"
                className="rounded-lg px-3 py-3 text-ink hover:bg-sand"
                onClick={closeMobile}
              >
                Account
              </Link>
              {platformAdmin ? (
                <>
                  {presentationDemo ? (
                    <ExitPresentationDemoButton
                      className="rounded-lg px-3 py-3 text-left text-ink hover:bg-sand"
                      onDone={closeMobile}
                    />
                  ) : (
                    <Link
                      href="/sales-demo"
                      className="rounded-lg px-3 py-3 text-ink hover:bg-sand"
                      onClick={closeMobile}
                    >
                      Sales demo
                    </Link>
                  )}
                  <Link
                    href="/admin"
                    className="rounded-lg px-3 py-3 text-ink hover:bg-sand"
                    onClick={closeMobile}
                  >
                    Admin
                  </Link>
                </>
              ) : null}
              {settingsItems.length > 0 ? (
                <>
                  <button
                    type="button"
                    className="flex w-full items-center rounded-lg px-3 py-3 text-left text-ink hover:bg-sand"
                    aria-expanded={mobileSettingsOpen}
                    onClick={() => setMobileSettingsOpen((v) => !v)}
                  >
                    <span className="flex-1">Settings</span>
                    <span className="text-sm text-ink-soft" aria-hidden>
                      {mobileSettingsOpen ? "▾" : "›"}
                    </span>
                  </button>
                  {mobileSettingsOpen
                    ? settingsItems.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={
                            item.label === "Logs"
                              ? "flex items-center gap-2 rounded-lg py-3 pl-6 pr-3 text-ink hover:bg-sand"
                              : "rounded-lg py-3 pl-6 pr-3 text-ink hover:bg-sand"
                          }
                          onClick={closeMobile}
                        >
                          {item.label === "Logs" ? (
                            <>
                              <svg
                                className="h-4 w-4 shrink-0"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                aria-hidden
                              >
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <path d="M14 2v6h6" />
                                <path d="M8 13h8M8 17h6" />
                              </svg>
                              <span className="flex-1">Logs</span>
                            </>
                          ) : (
                            item.label
                          )}
                        </Link>
                      ))
                    : null}
                </>
              ) : null}
              <button
                type="button"
                disabled={pending}
                className="rounded-lg px-3 py-3 text-left text-ink hover:bg-sand disabled:opacity-60"
                onClick={signOut}
              >
                {pending ? "Signing out…" : "Sign out"}
              </button>
            </nav>
          </div>
        </>
      ) : null}
    </header>
  );
}
