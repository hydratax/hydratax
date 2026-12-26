"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { RaiseTicketButton } from "@/components/support/raise-ticket-button";
import { ExitPresentationDemoButton } from "@/components/exit-presentation-demo-button";

const TOP_LEVEL_PATHS = new Set([
  "/dashboard",
  "/clients",
  "/tasks",
  "/chat",
]);

type NavItem = { href: string; label: string };

function titleForPath(pathname: string, isSingleUser = false): string {
  if (pathname.startsWith("/dashboard")) return "HydraTax";
  if (pathname.startsWith("/clients")) return isSingleUser ? "Filer" : "Clients";
  if (pathname.startsWith("/self-assessment")) return "Self Assessment";
  if (pathname.startsWith("/filings/corporation-tax")) return "Corporation Tax";
  if (pathname.startsWith("/filings/annual-accounts")) return "Annual Accounts";
  if (pathname.startsWith("/filings/confirmation-statement"))
    return "Confirmation";
  if (pathname.startsWith("/filings")) return "Filings";
  if (pathname.startsWith("/tasks")) return "Tasks";
  if (pathname.startsWith("/chat")) return "Team Chat";
  if (pathname.startsWith("/settings")) return "Account";
  if (pathname.startsWith("/company-secretarial")) return "Secretarial";
  if (pathname.startsWith("/subscribe")) return "Plans";
  return "HydraTax";
}

function initialsFromEmail(email: string | null | undefined): string {
  if (!email) return "HT";
  const local = email.split("@")[0] ?? "HT";
  return local.slice(0, 2).toUpperCase();
}

export function NativeAppChrome({
  children,
  unreadTasksCount = 0,
  unreadChatCount = 0,
  userEmail,
  isSingleUser = false,
  isAdminTasksOnly = false,
  canManageTeam = false,
  canViewLogs = false,
  platformAdmin = false,
  presentationDemo = false,
}: {
  children: React.ReactNode;
  unreadTasksCount?: number;
  unreadChatCount?: number;
  userEmail?: string | null;
  isSingleUser?: boolean;
  isAdminTasksOnly?: boolean;
  canManageTeam?: boolean;
  canViewLogs?: boolean;
  platformAdmin?: boolean;
  presentationDemo?: boolean;
}) {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const showBack = !TOP_LEVEL_PATHS.has(pathname);
  const title = titleForPath(pathname, isSingleUser);
  const isFullScreenChat = pathname.startsWith("/chat");
  const settingsItems: NavItem[] = isSingleUser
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

  useEffect(() => {
    setMenuOpen(false);
    setSettingsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSettingsOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
    setSettingsOpen(false);
  }

  const tabs = isAdminTasksOnly
    ? [
        { href: "/tasks", label: "Tasks", badge: unreadTasksCount, icon: "tasks" as const },
        { href: "/chat", label: "Chat", badge: unreadChatCount, icon: "chat" as const },
      ]
    : [
        { href: "/dashboard", label: "Home", badge: 0, icon: "home" as const },
        {
          href: "/clients",
          label: isSingleUser ? "Filer" : "Clients",
          badge: 0,
          icon: "clients" as const,
        },
        { href: "/tasks", label: "Tasks", badge: unreadTasksCount, icon: "tasks" as const },
        ...(!isSingleUser
          ? [{ href: "/chat", label: "Chat", badge: unreadChatCount, icon: "chat" as const }]
          : []),
      ];

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#f7faf9]">
      {/* Fixed native iOS-style translucent top navigation bar (never scrolls away) */}
      <header
        style={{
          paddingTop: "env(safe-area-inset-top)",
        }}
        className="fixed inset-x-0 top-0 z-50 border-b border-black/[0.06] bg-white/95 backdrop-blur-xl"
      >
        <div className="flex h-14 w-full items-center justify-between gap-2 px-4">
          <div className="flex w-16 shrink-0 items-center">
            {showBack ? (
              <button
                type="button"
                onClick={() => router.back()}
                className="inline-flex items-center gap-0.5 rounded-full py-1.5 pr-2 text-sm font-semibold text-sea active:opacity-60"
                aria-label="Go back"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>Back</span>
              </button>
            ) : (
              <Link href="/dashboard" className="flex items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/logo.png"
                  alt="HydraTax"
                  className="h-7 w-7 rounded-lg object-contain"
                />
              </Link>
            )}
          </div>

          <h1 className="min-w-0 flex-1 truncate text-center text-[15px] font-bold tracking-tight text-ink">
            {title}
          </h1>

          <div className="flex w-16 shrink-0 items-center justify-end">
            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="native-app-menu"
              onClick={() => {
                setMenuOpen((open) => !open);
                if (menuOpen) setSettingsOpen(false);
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-sea/20 bg-sea/10 text-xs font-bold text-sea active:scale-95"
            >
              {initialsFromEmail(userEmail)}
            </button>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[60] bg-ink/40"
            aria-label="Close menu"
            onClick={closeMenu}
          />
          <div
            id="native-app-menu"
            className="fixed inset-x-0 z-[70] overflow-y-auto overscroll-contain border-b border-line bg-white px-4 py-4 shadow-lg"
            style={{
              top: "calc(56px + env(safe-area-inset-top))",
              bottom: 0,
              paddingBottom: "calc(24px + env(safe-area-inset-bottom))",
            }}
          >
            <nav className="mx-auto flex w-full max-w-3xl flex-col gap-0.5 text-base font-semibold">
              {userEmail ? (
                <p className="truncate px-3 pb-2 text-xs text-ink-soft">
                  {userEmail}
                </p>
              ) : null}

              <RaiseTicketButton variant="menu" userEmail={userEmail} />

              <Link
                href="/settings/account"
                className="rounded-lg px-3 py-3 text-ink"
                onClick={closeMenu}
              >
                Account
              </Link>
              {platformAdmin ? (
                <>
                  {presentationDemo ? (
                    <ExitPresentationDemoButton
                      className="rounded-lg px-3 py-3 text-left text-ink"
                      onDone={closeMenu}
                    />
                  ) : (
                    <Link
                      href="/sales-demo"
                      className="rounded-lg px-3 py-3 text-ink"
                      onClick={closeMenu}
                    >
                      Sales demo
                    </Link>
                  )}
                  <Link
                    href="/admin"
                    className="rounded-lg px-3 py-3 text-ink"
                    onClick={closeMenu}
                  >
                    Admin
                  </Link>
                </>
              ) : null}
              {settingsItems.length > 0 ? (
                <>
                  <button
                    type="button"
                    className="flex w-full items-center rounded-lg px-3 py-3 text-left text-ink"
                    aria-expanded={settingsOpen}
                    onClick={() => setSettingsOpen((open) => !open)}
                  >
                    <span className="flex-1">Settings</span>
                    <span className="text-sm text-ink-soft" aria-hidden>
                      {settingsOpen ? "▾" : "›"}
                    </span>
                  </button>
                  {settingsOpen
                    ? settingsItems.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          className="rounded-lg py-3 pl-6 pr-3 text-ink"
                          onClick={closeMenu}
                        >
                          {item.label}
                        </Link>
                      ))
                    : null}
                </>
              ) : null}
              <SignOutButton
                next="/sign-in"
                className="rounded-lg px-3 py-3 text-left text-ink"
              />
            </nav>
          </div>
        </>
      ) : null}

      {/* Main app content area (padded below fixed top bar & above fixed bottom tab bar) */}
      <main
        style={{
          paddingTop: isFullScreenChat
            ? "calc(56px + env(safe-area-inset-top))"
            : "calc(72px + env(safe-area-inset-top))",
          paddingBottom: isFullScreenChat
            ? "calc(64px + env(safe-area-inset-bottom))"
            : "calc(88px + env(safe-area-inset-bottom))",
        }}
        className={
          isFullScreenChat
            ? "flex flex-1 flex-col"
            : "mx-auto w-full max-w-3xl flex-1 px-4"
        }
      >
        {children}
      </main>

      {/* Native iOS-style frosted bottom tab bar */}
      <nav
        aria-label="App navigation"
        style={{
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
        className="fixed inset-x-0 bottom-0 z-50 border-t border-black/[0.08] bg-white/95 backdrop-blur-xl"
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
          }}
          className="mx-auto h-16 w-full max-w-lg items-center px-1"
        >
          {tabs.map((tab) => {
            const active =
              tab.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`relative flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
                  active ? "text-sea" : "text-ink-soft"
                }`}
              >
                <span className="relative">
                  <TabIcon name={tab.icon} active={active} />
                  {tab.badge > 0 ? (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white shadow-sm">
                      {tab.badge > 99 ? "99+" : tab.badge}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`text-[10px] leading-tight ${
                    active ? "font-bold text-sea" : "font-medium text-ink-soft"
                  }`}
                >
                  {tab.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function TabIcon({
  name,
  active,
}: {
  name: "home" | "clients" | "tasks" | "chat";
  active: boolean;
}) {
  const sw = active ? 2.2 : 1.8;
  switch (name) {
    case "home":
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill={active ? "rgba(15,118,110,0.14)" : "none"} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case "clients":
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill={active ? "rgba(15,118,110,0.14)" : "none"} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "tasks":
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill={active ? "rgba(15,118,110,0.14)" : "none"} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M8 10l2.2 2.2L15.5 7" />
          <path d="M8 16h8" />
        </svg>
      );
    case "chat":
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill={active ? "rgba(15,118,110,0.14)" : "none"} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      );
  }
}
