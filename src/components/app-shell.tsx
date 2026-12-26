import { cookies, headers } from "next/headers";
import { canAccessModule, canViewPracticeLogs, moduleAccessLabel } from "@/lib/access";
import { isNativeAppUserAgent } from "@/lib/native-app";
import { requireSession } from "@/server/auth/session";
import { isPlatformAdmin } from "@/server/auth/admin";
import { isPresentationDemoMode } from "@/server/demo/presentation-mode";
import { getUnreadTaskAndChatCount } from "@/server/actions/tasks";
import { getPracticeEntitlements } from "@/server/actions/account";
import { AppShellHeader } from "@/components/app-shell-header";
import { DeskBackButton } from "@/components/desk-back-button";
import { LearnerbeeCoachBubble } from "@/components/learnerbee/coach-bubble";
import { TeamChatBubble } from "@/components/tasks/team-chat-bubble";
import { NativeAppChrome } from "@/components/mobile/native-app-chrome";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const [session, hdrs, cookieStore] = await Promise.all([
    requireSession(),
    headers(),
    cookies(),
  ]);
  const isNativeApp =
    isNativeAppUserAgent(hdrs.get("user-agent")) ||
    cookieStore.get("hydra_native_preview")?.value === "1";
  const full = session.moduleAccesses.includes("full");
  const isAdminTasksOnly =
    !full &&
    session.moduleAccesses.length === 1 &&
    session.moduleAccesses[0] === "admin";
  const admin = isPlatformAdmin(session.email);
  const [presentationDemo, unread, entitlements] = await Promise.all([
    admin ? isPresentationDemoMode() : Promise.resolve(false),
    getUnreadTaskAndChatCount().catch(() => ({ tasks: 0, chat: 0, total: 0 })),
    getPracticeEntitlements().catch(() => null),
  ]);
  const isSingleUser =
    !presentationDemo &&
    !(entitlements?.modules.includes("practice_desk") ?? false);
  const canManageTeam = full && !isSingleUser;
  const canViewLogs = canViewPracticeLogs(session);

  /** Filing rails — filtered to the modules this user has access to. */
  const serviceItems = isAdminTasksOnly || isSingleUser
    ? []
    : [
        { href: "/filings", label: "Overview" },
        ...(canAccessModule(session.moduleAccesses, "corporation_tax")
          ? [{ href: "/filings/corporation-tax", label: "Corporation Tax" }]
          : []),
        ...(canAccessModule(session.moduleAccesses, "vat")
          ? [{ href: "/clients?desk=vat", label: "VAT" }]
          : []),
        ...(canAccessModule(session.moduleAccesses, "self_assessment")
          ? [{ href: "/clients?desk=sa", label: "Self Assessment" }]
          : []),
        ...(canAccessModule(session.moduleAccesses, "payroll")
          ? [{ href: "/clients?desk=payroll", label: "PAYE" }]
          : []),
        ...(full
          ? [
              {
                label: "Companies House",
                children: [
                  {
                    href: "/filings/confirmation-statement",
                    label: "Confirmation Statement",
                  },
                  {
                    href: "/filings/annual-accounts",
                    label: "Annual accounts",
                  },
                  {
                    href: "/company-secretarial",
                    label: "Company Secretarial",
                  },
                ],
              },
            ]
          : []),
      ];

  const links = isAdminTasksOnly
    ? [{ href: "/support", label: "Support" }]
    : [
        { href: "/", label: "Home" },
        { href: "/dashboard", label: "Dashboard" },
        { href: "/support", label: "Support" },
      ];

  // Native iOS / Android app shell: bottom tabs cover desk destinations.
  if (isNativeApp) {
    return (
      <NativeAppChrome
        unreadTasksCount={unread.tasks}
        unreadChatCount={unread.chat}
        userEmail={session.email}
        isSingleUser={isSingleUser}
        isAdminTasksOnly={isAdminTasksOnly}
        canManageTeam={canManageTeam}
        canViewLogs={canViewLogs}
        platformAdmin={admin}
        presentationDemo={presentationDemo}
      >
        {children}
      </NativeAppChrome>
    );
  }

  return (
    <div className="min-h-screen">
      <AppShellHeader
        serviceItems={serviceItems}
        links={links}
        accessBadge={
          !full ? moduleAccessLabel(session.moduleAccesses) : null
        }
        unreadTasksCount={unread.total}
        userEmail={session.email}
        canManageTeam={canManageTeam}
        canViewLogs={canViewLogs}
        singleUser={isSingleUser}
        platformAdmin={admin}
        presentationDemo={presentationDemo}
      />
      <main className="mx-auto max-w-6xl px-4 pb-8 pt-20 md:px-6 md:py-10">
        <DeskBackButton />
        {children}
      </main>
      {!isSingleUser ? (
        <TeamChatBubble
          currentUserId={session.userId}
          initialUnreadCount={unread.chat}
        />
      ) : null}
      <LearnerbeeCoachBubble />
    </div>
  );
}
