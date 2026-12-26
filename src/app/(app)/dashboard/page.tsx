import Link from "next/link";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isNativeAppRequest, planUpgradeHref } from "@/lib/native-app";
import { getUnreadTaskAndChatCount } from "@/server/actions/tasks";
import { listClients } from "@/server/actions/clients";
import { searchFieldsFromClient } from "@/lib/client-search";
import { requireSession } from "@/server/auth/session";
import { getHmrcEnvInfo } from "@/server/actions/hmrc-connect";
import { getPracticeEntitlements } from "@/server/actions/account";
import { DashboardClientFilters } from "@/components/dashboard-client-filters";
import { DashboardServiceCard } from "@/components/dashboard-service-card";
import {
  DashboardVisualOverview,
  type DeskBucket,
} from "@/components/dashboard-visual-overview";
import {
  loadPracticeMemberRoster,
  loadPracticePerformanceEvents,
} from "@/server/analytics/practice-metrics";
import { listTeamMembers } from "@/server/actions/team";
import {
  moduleLabel,
  pricingHashForModule,
  type ServiceModule,
} from "@/lib/entitlements";
import { canAccessModule, moduleAccessLabel } from "@/lib/access";
import { displayPracticeName } from "@/lib/practice-name";
import { clientSlugFor } from "@/lib/client-slug";
import { personKeySlug } from "@/lib/sa-taxpayer";
import { loadSaDeskRows } from "@/server/sa/load-sa-desk-rows";
import { derivePayrollClientSummary } from "@/lib/payroll-client-status";
import { deriveVatClientSummary } from "@/lib/vat-client-status";
import { deriveCtClientSummary } from "@/lib/ct-client-status";
import { normalizeWorkStage } from "@/lib/client-work-stage";
import type { ClientCompaniesHouseSnapshot } from "@/server/companies-house/enrich-client";
import type { VatClientListItem } from "@/components/vat-clients-list";
import type { PayrollClientListItem } from "@/components/payroll-clients-list";
import type { CtClientListItem } from "@/components/ct-clients-list";

function buildRailLinks(): {
  module: ServiceModule | "invoices";
  title: string;
  href: string;
  blurb: string;
  label?: string;
}[] {
  /** Always the desk list — never deep-link into one client's return. */
  return [
    {
      module: "vat",
      title: "MTD VAT",
      href: "/clients?desk=vat",
      blurb: "VAT clients · then file",
    },
    {
      module: "corporation_tax",
      title: "CT600",
      href: "/clients?desk=ct600",
      blurb: "Accounts Production and CT600 Submission",
    },
    {
      module: "self_assessment",
      title: "Self Assessment",
      href: "/clients?desk=sa",
      blurb: "People, partnerships & personal UTR",
    },
    {
      module: "payroll",
      title: "PAYE / RTI",
      href: "/clients?desk=payroll",
      blurb: "Employers · FPS & EPS",
    },
    {
      module: "company_secretarial",
      title: "Company Secretarial",
      href: "/company-secretarial",
      blurb: "Ltd companies · CH web filings",
    },
    {
      module: "invoices",
      title: "Invoices",
      href: "/invoices",
      blurb: "Bill any client · search & create",
      label: "Invoices",
    },
  ];
}

export default async function DashboardPage() {
  const session = await requireSession();
  const [hdrs, cookieStore] = await Promise.all([headers(), cookies()]);
  const isNativeApp = isNativeAppRequest(
    hdrs.get("user-agent"),
    cookieStore.get("hydra_native_preview")?.value,
  );
  // Admin-only team members use Tasks & Team Chat only.
  if (
    session.moduleAccesses.length === 1 &&
    session.moduleAccesses[0] === "admin"
  ) {
    redirect("/tasks");
  }
  const { isPresentationDemoMode } = await import(
    "@/server/demo/presentation-mode"
  );
  const [clients, hmrc, entitlements, presentationDemo, unread, teamMembers] =
    await Promise.all([
      listClients(),
      getHmrcEnvInfo(),
      getPracticeEntitlements(),
      isPresentationDemoMode(),
      getUnreadTaskAndChatCount().catch(() => ({
        tasks: 0,
        chat: 0,
        total: 0,
      })),
      listTeamMembers().catch(() => []),
    ]);
  const peers = clients.map((c) => ({ id: c.id, name: c.name }));
  const unlocked = new Set(entitlements.modules);
  const hasFullAccess = session.moduleAccesses.includes("full");

  // Single-product users go straight to their module desk.
  // Only show the Practice overview (/dashboard) for Practice desk plans or multi-module users.
  const SINGLE_MODULE_ROUTES = {
    self_assessment: "/clients?desk=sa",
    vat: "/clients?desk=vat",
    corporation_tax: "/clients?desk=ct600",
    payroll: "/clients?desk=payroll",
    company_secretarial: "/company-secretarial",
  } as const;
  type PrimaryModule = keyof typeof SINGLE_MODULE_ROUTES;
  const PRIMARY_MODULES = Object.keys(SINGLE_MODULE_ROUTES) as PrimaryModule[];
  const canAccessPrimary = (mod: PrimaryModule) =>
    mod === "company_secretarial"
      ? hasFullAccess
      : canAccessModule(session.moduleAccesses, mod);

  if (!presentationDemo && !unlocked.has("practice_desk")) {
    const activePrimaryModules = PRIMARY_MODULES.filter(
      (mod) => unlocked.has(mod) && (hasFullAccess || canAccessPrimary(mod)),
    );
    if (activePrimaryModules.length === 1) {
      redirect(SINGLE_MODULE_ROUTES[activePrimaryModules[0]]);
    }
    // Only redirect straight to Self Assessment if the user specifically
    // signed up via a Self Assessment promo/ad link (hydra_signup_module === "self-assessment").
    // General signups land on /dashboard so they can choose which module to use first.
    if (
      activePrimaryModules.length === 0 &&
      entitlements.orgType !== "practice" &&
      !session.local
    ) {
      const { createClient } = await import("@/lib/supabase/server");
      const sb = await createClient();
      const { data: userData } = await sb.auth.getUser();
      const signupModule = String(
        userData?.user?.user_metadata?.hydra_signup_module ?? "",
      );
      if (signupModule === "self-assessment") {
        redirect("/clients?desk=sa");
      }
    }
  }

  // Team members restricted to a single filing module also go straight to their desk.
  if (!presentationDemo && !hasFullAccess) {
    const grantedPrimary = PRIMARY_MODULES.filter(canAccessPrimary);
    if (grantedPrimary.length === 1) {
      redirect(SINGLE_MODULE_ROUTES[grantedPrimary[0]]);
    }
  }

  const railLinks = buildRailLinks();
  // Desk cards use data already on the client row — no per-client VAT/CT/PAYE
  // return fetches (those N+1 round-trips made local nav multi-second).
  const saDesk = await loadSaDeskRows(clients);
  /** People for SA — never count limited company entities as SA clients. */
  const saPeopleCount =
    saDesk.directors.length + saDesk.soleTraders.length;
  const payeClients = clients.filter(
    (c) => c.isEmployer || Boolean(c.payeRef?.trim()),
  );
  const vatClients = clients.filter((c) => c.isVatRegistered);
  const ltdClients = clients.filter((c) => c.type === "limited_company");

  const payrollItems: PayrollClientListItem[] = payeClients.map((c) => ({
    id: c.id,
    slug: clientSlugFor({ id: c.id, name: c.name }, peers),
    name: c.name,
    type: c.type as PayrollClientListItem["type"],
    accountsOfficeRef: c.accountsOfficeRef,
    payeRef: c.payeRef,
    utr: c.utr,
    nino: c.nino,
    contactPhone: c.contactPhone,
    search: searchFieldsFromClient(c),
    employeeCount: 0,
    customStatus: c.deskProfile?.customStatuses?.paye ?? null,
    payroll: derivePayrollClientSummary([], []),
  }));

  const vatItems: VatClientListItem[] = vatClients.map((c) => ({
    id: c.id,
    slug: clientSlugFor({ id: c.id, name: c.name }, peers),
    name: c.name,
    type: c.type as VatClientListItem["type"],
    vrn: c.vrn,
    utr: c.utr,
    nino: c.nino,
    contactPhone: c.contactPhone,
    search: searchFieldsFromClient(c),
    customStatus: c.deskProfile?.customStatuses?.vat ?? null,
    vat: deriveVatClientSummary({
      returns: [],
      workStage: normalizeWorkStage(c.deskProfile?.workStage),
      workLog: c.deskProfile?.workLog ?? null,
      portal: c.deskProfile?.portal ?? null,
    }),
  }));

  const ctItems: CtClientListItem[] = ltdClients.map((c) => {
    const ch =
      ("companiesHouse" in c
        ? (c.companiesHouse as ClientCompaniesHouseSnapshot | null)
        : null) ?? null;
    return {
      id: c.id,
      slug: clientSlugFor({ id: c.id, name: c.name }, peers),
      name: c.name,
      utr: c.utr,
      nino: c.nino,
      contactPhone: c.contactPhone,
      search: searchFieldsFromClient(c),
      customStatus: c.deskProfile?.customStatuses?.ct ?? null,
      ct: deriveCtClientSummary({
        returns: [],
        workStage: normalizeWorkStage(c.deskProfile?.workStage),
        companiesHouse: ch,
      }),
    };
  });

  const stats = [
    {
      id: "clients" as const,
      label: "Clients",
      value: String(clients.length),
      hint: "Across your practice",
    },
    {
      id: "vat" as const,
      label: "VAT",
      value: String(clients.filter((c) => c.isVatRegistered).length),
      hint: "Registered VRNs",
    },
    {
      id: "paye" as const,
      label: "PAYE",
      value: String(payeClients.length),
      hint: "Employers on payroll",
    },
    {
      id: "sa" as const,
      label: "Self Assessment",
      value: String(saPeopleCount),
      hint: "Sole traders / directors",
    },
    {
      id: "ltd" as const,
      label: "Ltd companies",
      value: String(clients.filter((c) => c.type === "limited_company").length),
      hint: "CT600 eligible",
    },
  ];

  const canAccessRail = (mod: string) => {
    if (hasFullAccess) return true;
    if (
      mod === "vat" ||
      mod === "corporation_tax" ||
      mod === "self_assessment" ||
      mod === "payroll" ||
      mod === "invoices"
    ) {
      return canAccessModule(session.moduleAccesses, mod);
    }
    return false;
  };
  const visibleRailLinks = railLinks.filter((r) => canAccessRail(r.module));
  const visibleStats = stats.filter((s) => {
    if (hasFullAccess || s.id === "clients") return true;
    if (s.id === "vat") return canAccessModule(session.moduleAccesses, "vat");
    if (s.id === "paye")
      return canAccessModule(session.moduleAccesses, "payroll");
    if (s.id === "sa")
      return canAccessModule(session.moduleAccesses, "self_assessment");
    if (s.id === "ltd")
      return canAccessModule(session.moduleAccesses, "corporation_tax");
    return false;
  });

  const visualDesks: DeskBucket[] = [];
  if (canAccessRail("self_assessment")) {
    const allSa = [...saDesk.directors, ...saDesk.soleTraders];
    const saStatus = (stage: string): "done" | "drafted" | "left" => {
      if (stage === "submitted" || stage === "completed") return "done";
      if (
        stage === "drafted" ||
        stage === "in_progress" ||
        stage === "sent_for_approval" ||
        stage === "bank_statements_received"
      ) {
        return "drafted";
      }
      return "left";
    };
    const saAccounts = [
      ...saDesk.directors.map((d) => ({
        id: d.key,
        name: d.fullName,
        status: saStatus(d.workStage),
        statusLabel: d.workStage.replace(/_/g, " "),
        href: `/self-assessment/${personKeySlug(d.key)}`,
      })),
      ...saDesk.soleTraders.map((s) => ({
        id: s.id,
        name: s.name,
        status: saStatus(s.workStage),
        statusLabel: s.workStage.replace(/_/g, " "),
        href: `/clients/${s.slug}/self-assessment`,
      })),
    ];
    visualDesks.push({
      id: "sa",
      label: "Self Assessment (SA100)",
      href: "/clients?desk=sa",
      done: saAccounts.filter((a) => a.status === "done").length,
      drafted: saAccounts.filter((a) => a.status === "drafted").length,
      left: saAccounts.filter((a) => a.status === "left").length,
      accounts: saAccounts,
    });
  }
  if (canAccessRail("corporation_tax")) {
    const ctStatus = (st: string): "done" | "drafted" | "left" => {
      if (st === "submitted" || st === "accepted") return "done";
      if (st === "drafted" || st === "ready") return "drafted";
      return "left";
    };
    const ctAccounts = ctItems.map((c) => ({
      id: c.id,
      name: c.name,
      status: ctStatus(c.ct.status),
      statusLabel: c.ct.status.replace(/_/g, " "),
      href: `/clients/${c.slug}/corporation-tax`,
    }));
    visualDesks.push({
      id: "ct",
      label: "Accounts & CT600",
      href: "/clients?desk=ct600",
      done: ctAccounts.filter((a) => a.status === "done").length,
      drafted: ctAccounts.filter((a) => a.status === "drafted").length,
      left: ctAccounts.filter((a) => a.status === "left").length,
      accounts: ctAccounts,
    });
  }
  if (canAccessRail("vat")) {
    const vatStatus = (st: string): "done" | "drafted" | "left" => {
      if (st === "submitted" || st === "completed" || st === "approved") {
        return "done";
      }
      if (st === "drafted" || st === "emailed") return "drafted";
      return "left";
    };
    const vatAccounts = vatItems.map((v) => ({
      id: v.id,
      name: v.name,
      status: vatStatus(v.vat.status),
      statusLabel: v.vat.status.replace(/_/g, " "),
      href: `/clients/${v.slug}/vat`,
    }));
    visualDesks.push({
      id: "vat",
      label: "MTD VAT",
      href: "/clients?desk=vat",
      done: vatAccounts.filter((a) => a.status === "done").length,
      drafted: vatAccounts.filter((a) => a.status === "drafted").length,
      left: vatAccounts.filter((a) => a.status === "left").length,
      accounts: vatAccounts,
    });
  }
  if (canAccessRail("payroll")) {
    const payStatus = (st: string): "done" | "drafted" | "left" => {
      if (st === "submitted") return "done";
      if (st === "generated") return "drafted";
      return "left";
    };
    const payAccounts = payrollItems.map((p) => ({
      id: p.id,
      name: p.name,
      status: payStatus(p.payroll.status),
      statusLabel: p.payroll.status.replace(/_/g, " "),
      href: `/clients/${p.slug}/payroll`,
    }));
    visualDesks.push({
      id: "payroll",
      label: "PAYE / RTI",
      href: "/clients?desk=payroll",
      done: payAccounts.filter((a) => a.status === "done").length,
      drafted: payAccounts.filter((a) => a.status === "drafted").length,
      left: payAccounts.filter((a) => a.status === "left").length,
      accounts: payAccounts,
    });
  }

  const canSeePerformance =
    session.role === "owner" ||
    canAccessModule(session.moduleAccesses, "performance");

  // Load real user_id-keyed member roster + exhaustive practice performance events
  const { roster: memberRoster, idAliasMap } = canSeePerformance
    ? await loadPracticeMemberRoster({
        practiceId: session.practiceId,
        currentUserId: session.userId,
        currentEmail: session.email,
        currentRole: session.role,
      }).catch(() => ({
        roster: [
          {
            id: session.userId,
            name: (session.email ?? "").split("@")[0] || "Practice Owner",
            role: session.role === "owner" ? "Owner" : "Admin",
          },
        ],
        idAliasMap: new Map([[session.userId, session.userId]]),
      }))
    : { roster: [], idAliasMap: new Map<string, string>() };

  const performanceEvents = canSeePerformance
    ? await loadPracticePerformanceEvents({
        practiceId: session.practiceId,
        defaultActorId: session.userId,
        clients,
        idAliasMap,
      }).catch(() => [])
    : [];

  return (
    <div className="space-y-6 md:space-y-9">
      <div
        data-tour="dashboard-hero"
        className="dashboard-hero flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sea sm:text-sm">
            {presentationDemo ? "Sales demo" : "Practice overview"}
          </p>
          <h1 className="display mt-1.5 text-2xl text-ink sm:mt-2 sm:text-4xl md:text-5xl">
            {displayPracticeName(session.practiceName)}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-soft sm:mt-2 sm:text-base">
            {presentationDemo
              ? `${clients.length} presentation clients · real practice hidden`
              : `${clients.length} clients · HMRC ${
                  hmrc.env === "production" ? "live" : "test"
                }${
                  hmrc.configured
                    ? " credentials configured"
                    : " · connect credentials in Settings"
                }${
                  entitlements.orgType === "practice"
                    ? " · accountancy practice"
                    : ""
                }${entitlements.hasAnyPaid ? "" : " · plan not linked yet"}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/tasks"
            data-tour="dashboard-tasks"
            className="btn btn-secondary inline-flex items-center gap-2 text-sm"
          >
            <span>Tasks</span>
            {unread.total > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
                {unread.total > 99 ? "99+" : unread.total}
              </span>
            ) : null}
          </Link>
        </div>
      </div>

      {canSeePerformance ? (
        <DashboardVisualOverview
          desks={visualDesks}
          events={performanceEvents}
          members={memberRoster}
          totalClients={clients.length}
          practiceName={displayPracticeName(session.practiceName)}
        />
      ) : null}

      <section data-tour="dashboard-services">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="display text-2xl text-ink">Your services</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {hasFullAccess ? (
                <>
                  Access follows your active payment plan
                  {entitlements.plans.length
                    ? ` (${entitlements.plans.map((p) => p.label).join(", ")})`
                    : ""}
                  .
                </>
              ) : (
                <>
                  Your granted access:{" "}
                  {moduleAccessLabel(session.moduleAccesses)}.
                </>
              )}
            </p>
          </div>
        </div>
        <div className="mt-4 grid auto-rows-fr gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleRailLinks.map((rail) => {
            const open =
              rail.module === "invoices"
                ? canAccessModule(session.moduleAccesses, "invoices")
                : unlocked.has(rail.module);
            const pricingHref =
              rail.module === "invoices"
                ? "/pricing#practice"
                : `/pricing#${pricingHashForModule(rail.module)}`;
            return (
              <DashboardServiceCard
                key={rail.title}
                href={
                  open
                    ? rail.href
                    : planUpgradeHref(isNativeApp, pricingHref)
                }
                module={rail.module}
                moduleLabel={
                  rail.label ??
                  moduleLabel(rail.module as ServiceModule)
                }
                title={rail.title}
                blurb={rail.blurb}
                locked={!open}
                cta={
                  open
                    ? "Open"
                    : isNativeApp
                      ? "View plans"
                      : "Unlock on Pricing →"
                }
                pendingLabel={
                  open
                    ? `Opening ${rail.title}…`
                    : isNativeApp
                      ? "Opening plans…"
                      : "Opening pricing…"
                }
              />
            );
          })}
        </div>
      </section>

      <div data-tour="dashboard-clients">
        <DashboardClientFilters
        clients={clients.map((c) => ({
          id: c.id,
          slug: clientSlugFor({ id: c.id, name: c.name }, peers),
          name: c.name,
          type: c.type as "sole_trader" | "limited_company" | "partnership",
          isVatRegistered: c.isVatRegistered,
          isEmployer: c.isEmployer,
          vrn: c.vrn,
          utr: c.utr,
          nino: c.nino,
          contactPhone: c.contactPhone,
          address: c.address,
          search: searchFieldsFromClient(c),
          companyNumber: c.companyNumber,
          payeRef: c.payeRef,
          companiesHouse:
            "companiesHouse" in c
              ? (c.companiesHouse as ClientCompaniesHouseSnapshot | null)
              : null,
        }))}
        vatItems={vatItems}
        payrollItems={payrollItems}
        ctItems={ctItems}
        saDirectors={saDesk.directors}
        saSoleTraders={saDesk.soleTraders}
        unlockedModules={entitlements.modules}
        stats={visibleStats}
        canAddClients={hasFullAccess && unlocked.has("clients")}
      />
      </div>
    </div>
  );
}
