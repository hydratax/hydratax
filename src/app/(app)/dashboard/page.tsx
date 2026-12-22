import Link from "next/link";
import { redirect } from "next/navigation";
import { getUnreadTaskAndChatCount } from "@/server/actions/tasks";
import { listClients } from "@/server/actions/clients";
import { requireSession } from "@/server/auth/session";
import { getHmrcEnvInfo } from "@/server/actions/hmrc-connect";
import { getPracticeEntitlements } from "@/server/actions/account";
import { DashboardClientFilters } from "@/components/dashboard-client-filters";
import { DashboardServiceCard } from "@/components/dashboard-service-card";
import {
  moduleLabel,
  pricingHashForModule,
  type ServiceModule,
} from "@/lib/entitlements";
import { canAccessModule, moduleAccessLabel } from "@/lib/access";
import { displayPracticeName } from "@/lib/practice-name";
import { clientSlugFor } from "@/lib/client-slug";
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
  const [clients, hmrc, entitlements, presentationDemo, unread] =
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
    ]);
  const peers = clients.map((c) => ({ id: c.id, name: c.name }));
  const unlocked = new Set(entitlements.modules);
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

  const hasFullAccess = session.moduleAccesses.includes("full");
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

  return (
    <div className="space-y-9">
      <div className="dashboard-hero flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
            {presentationDemo ? "Sales demo" : "Practice overview"}
          </p>
          <h1 className="display mt-2 text-4xl text-ink md:text-5xl">
            {displayPracticeName(session.practiceName)}
          </h1>
          <p className="mt-2 max-w-2xl text-ink-soft">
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

      <section>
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
                href={open ? rail.href : pricingHref}
                module={rail.module}
                moduleLabel={
                  rail.label ??
                  moduleLabel(rail.module as ServiceModule)
                }
                title={rail.title}
                blurb={rail.blurb}
                locked={!open}
                cta={open ? "Open" : "Unlock on Pricing →"}
                pendingLabel={
                  open ? `Opening ${rail.title}…` : "Opening pricing…"
                }
              />
            );
          })}
        </div>
      </section>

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
  );
}
