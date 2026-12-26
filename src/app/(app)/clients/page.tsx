import Link from "next/link";
import { cookies, headers } from "next/headers";
import { isNativeAppUserAgent } from "@/lib/native-app";
import { NativeClientsCardsView } from "@/components/mobile/native-clients-list";
import { listClients } from "@/server/actions/clients";
import { getPracticeEntitlements } from "@/server/actions/account";
import { ClientsList, type ClientListItem } from "@/components/clients-list";
import {
  PayrollClientsList,
  type PayrollClientListItem,
} from "@/components/payroll-clients-list";
import {
  VatClientsList,
  type VatClientListItem,
} from "@/components/vat-clients-list";
import {
  CtClientsList,
  type CtClientListItem,
} from "@/components/ct-clients-list";
import { RefreshCompaniesHouseButton } from "@/components/refresh-companies-house-button";
import { SaDirectorsList } from "@/components/sa-directors-list";
import { PartnershipDeskList } from "@/components/partnership-desk-list";
import type { ClientCompaniesHouseSnapshot } from "@/server/companies-house/enrich-client";
import { clientSlugFor } from "@/lib/client-slug";
import { canRefreshCompaniesHouse } from "@/lib/access";
import { requireSession } from "@/server/auth/session";
import { derivePayrollClientSummary } from "@/lib/payroll-client-status";
import { deriveVatClientSummary } from "@/lib/vat-client-status";
import { deriveCtClientSummary } from "@/lib/ct-client-status";
import { normalizeWorkStage } from "@/lib/client-work-stage";
import { loadSaDeskRows } from "@/server/sa/load-sa-desk-rows";

type Desk = "all" | "sa" | "partnership" | "ct600" | "vat" | "payroll";

const DESK_META: Record<
  Desk,
  { title: string; subtitle: string; empty: string }
> = {
  all: {
    title: "Clients",
    subtitle:
      "Everyone on this practice — individuals, partnerships and companies.",
    empty: "No clients yet.",
  },
  sa: {
    title: "Self Assessment",
    subtitle:
      "Individuals — tax year 6 April to 5 April, file online by 31 January. Personal UTR and NINO, not company Corporation Tax.",
    empty: "No Self Assessment people yet.",
  },
  partnership: {
    title: "Partnership return (SA800)",
    subtitle:
      "Partnership clients only — open SA800 stationery. Sole traders and limited companies are on their own desks.",
    empty: "No partnership clients yet.",
  },
  ct600: {
    title: "Companies · Corporation Tax",
    subtitle:
      "Limited companies only — company UTR, CT600 and accounts. Separate from personal Self Assessment.",
    empty: "No limited company clients yet.",
  },
  vat: {
    title: "VAT clients",
    subtitle: "Clients marked VAT-registered for MTD obligations.",
    empty: "No VAT-registered clients yet.",
  },
  payroll: {
    title: "Payroll clients",
    subtitle: "Employers set up for PAYE / RTI.",
    empty: "No employer clients yet.",
  },
};

function parseDesk(raw: string | undefined): Desk {
  if (
    raw === "sa" ||
    raw === "partnership" ||
    raw === "ct600" ||
    raw === "vat" ||
    raw === "payroll"
  ) {
    return raw;
  }
  return "all";
}

function matchesDesk(
  type: string,
  isVatRegistered: boolean,
  isEmployer: boolean,
  desk: Desk,
  vrn?: string | null,
  payeRef?: string | null,
): boolean {
  switch (desk) {
    case "sa":
      return type === "sole_trader" || type === "partnership";
    case "partnership":
      return type === "partnership";
    case "ct600":
      return type === "limited_company";
    case "vat":
      return isVatRegistered || Boolean(vrn?.trim());
    case "payroll":
      return isEmployer || Boolean(payeRef?.trim());
    case "all":
      return true;
    default:
      return true;
  }
}

type Props = {
  searchParams: Promise<{
    imported?: string;
    skipped?: string;
    desk?: string;
  }>;
};

export default async function ClientsPage({ searchParams }: Props) {
  const [session, hdrs, cookieStore] = await Promise.all([
    requireSession(),
    headers(),
    cookies(),
  ]);
  const isNativeApp =
    isNativeAppUserAgent(hdrs.get("user-agent")) ||
    cookieStore.get("hydra_native_preview")?.value === "1";
  const params = await searchParams;
  const imported = params.imported ? Number(params.imported) : 0;
  const skipped = params.skipped ? Number(params.skipped) : 0;
  const desk = parseDesk(params.desk);
  const meta = DESK_META[desk];
  const showChRefreshButton = canRefreshCompaniesHouse(session);

  // Do not call Companies House on list load — that blocked every navigation.
  // Use the Refresh Companies House button when a live pull is needed.

  const [clients, entitlements] = await Promise.all([
    listClients(),
    getPracticeEntitlements(),
  ]);
  const isSingleUser =
    entitlements.orgType !== "practice" &&
    !entitlements.modules.includes("practice_desk");
  const peers = clients.map((c) => ({ id: c.id, name: c.name }));

  if (desk === "partnership") {
    const partnerships = clients
      .filter((c) => c.type === "partnership")
      .map((c) => ({
        id: c.id,
        slug: clientSlugFor({ id: c.id, name: c.name }, peers),
        name: c.name,
        utr: c.utr,
      }));
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
              Practice
            </p>
            <h1 className="display mt-1 text-4xl text-ink md:text-5xl">
              {meta.title}
            </h1>
            <p className="mt-1 text-ink-soft">{meta.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/clients?desk=sa"
              className="btn btn-secondary text-sm"
            >
              ← Self Assessment
            </Link>
            <Link
              href="/clients/bulk-email?desk=sa"
              className="btn btn-secondary text-sm"
            >
              Bulk email
            </Link>
            <Link href="/clients/import" className="btn btn-secondary text-sm">
              Import Excel
            </Link>
            <Link
              href="/clients/new?desk=partnership"
              className="btn btn-primary text-sm"
            >
              Add partnership
            </Link>
          </div>
        </div>

        {partnerships.length === 0 ? (
          <div className="service-tile px-5 py-10 text-center text-sm text-ink-soft">
            {meta.empty}{" "}
            <Link
              href="/clients/new?desk=partnership"
              className="font-semibold text-sea hover:underline"
            >
              Add a partnership
            </Link>
            .
          </div>
        ) : (
          <PartnershipDeskList partnerships={partnerships} />
        )}
      </div>
    );
  }

  if (desk === "sa") {
    const { directors, soleTraders } = await loadSaDeskRows(clients);
    const hasProfile = directors.length > 0 || soleTraders.length > 0;
    const saUnlocked = entitlements.modules.includes("self_assessment");
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {!isSingleUser ? (
              <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
                Practice
              </p>
            ) : null}
            <h1 className="display mt-1 text-4xl text-ink md:text-5xl">
              {meta.title}
            </h1>
            <p className="mt-1 text-ink-soft">
              {isSingleUser
                ? "We’ll guide you step by step through your 2025–26 Self Assessment tax return and submit it directly to HMRC."
                : meta.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!isSingleUser ? (
              <>
                <Link
                  href="/clients?desk=partnership"
                  className="btn btn-secondary text-sm"
                >
                  Partnerships (SA800)
                </Link>
                <Link
                  href="/clients/bulk-email?desk=sa"
                  className="btn btn-secondary text-sm"
                >
                  Bulk email
                </Link>
                <Link
                  href="/clients/import"
                  className="btn btn-secondary text-sm"
                >
                  Import Excel
                </Link>
                <Link
                  href="/clients/new?desk=sa"
                  className="btn btn-primary text-sm"
                >
                  Add client
                </Link>
              </>
            ) : hasProfile ? (
              <Link
                href={saUnlocked ? "/clients/new?desk=sa" : "/pricing#self-assessment"}
                className="btn btn-primary text-sm"
              >
                {saUnlocked ? "Add filer" : "Upgrade to Start"}
              </Link>
            ) : null}
          </div>
        </div>

        <SaDirectorsList
          directors={directors}
          soleTraders={soleTraders}
          singleUser={isSingleUser}
          saUnlocked={saUnlocked}
        />
      </div>
    );
  }

  const filtered = clients.filter((c) =>
    matchesDesk(
      c.type,
      c.isVatRegistered,
      c.isEmployer,
      desk,
      c.vrn,
      c.payeRef,
    ),
  );

  const items: ClientListItem[] = filtered.map((c) => ({
    id: c.id,
    slug: clientSlugFor({ id: c.id, name: c.name }, peers),
    name: c.name,
    type: c.type,
    companyNumber: c.companyNumber,
    utr: c.utr,
    vrn: c.vrn,
    isVatRegistered: c.isVatRegistered,
    isEmployer: c.isEmployer,
    companiesHouse:
      ("companiesHouse" in c
        ? (c.companiesHouse as ClientCompaniesHouseSnapshot | null)
        : null) ?? null,
  }));

  let payrollItems: PayrollClientListItem[] | null = null;
  if (desk === "payroll") {
    payrollItems = filtered.map((c) => ({
      id: c.id,
      slug: clientSlugFor({ id: c.id, name: c.name }, peers),
      name: c.name,
      type: c.type,
      accountsOfficeRef: c.accountsOfficeRef,
      payeRef: c.payeRef,
      employeeCount: 0,
      customStatus: c.deskProfile?.customStatuses?.paye ?? null,
      payroll: derivePayrollClientSummary([], []),
    }));
  }

  let vatItems: VatClientListItem[] | null = null;
  if (desk === "vat") {
    vatItems = filtered.map((c) => {
      const profile = c.deskProfile;
      return {
        id: c.id,
        slug: clientSlugFor({ id: c.id, name: c.name }, peers),
        name: c.name,
        type: c.type,
        vrn: c.vrn,
        customStatus: profile?.customStatuses?.vat ?? null,
        vat: deriveVatClientSummary({
          returns: [],
          workStage: normalizeWorkStage(profile?.workStage),
          workLog: profile?.workLog ?? null,
          portal: profile?.portal ?? null,
        }),
      };
    });
  }

  let ctItems: CtClientListItem[] | null = null;
  if (desk === "ct600") {
    ctItems = filtered.map((c) => {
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
  }

  const saDesk =
    desk === "all" ? await loadSaDeskRows(clients).catch(() => null) : null;

  const bulkEmailHref =
    desk === "vat"
      ? "/clients/bulk-email?desk=vat"
      : desk === "payroll"
        ? "/clients/bulk-email?desk=payroll"
        : "/clients/bulk-email";
  const addClientHref =
    desk === "vat" || desk === "payroll"
      ? `/clients/new?desk=${desk}`
      : "/clients/new";
  const showCompaniesHouseRefresh =
    showChRefreshButton && (desk === "all" || desk === "ct600");
  const hasSaPeople =
    Boolean(saDesk) &&
    ((saDesk?.directors.length ?? 0) > 0 ||
      (saDesk?.soleTraders.length ?? 0) > 0);

  const singleUserSubtitle =
    desk === "vat"
      ? "Connect your business and submit your MTD VAT returns directly to HMRC."
      : desk === "ct600"
        ? "Prepare your company accounts and submit your CT600 Corporation Tax return to HMRC."
        : desk === "payroll"
          ? "Run your payroll and submit FPS & EPS reports directly to HMRC."
          : meta.subtitle;

  const singleUserAddLabel =
    desk === "vat"
      ? entitlements.modules.includes("vat")
        ? "Add filer"
        : "Upgrade to Start"
      : desk === "ct600"
        ? entitlements.modules.includes("corporation_tax")
          ? "Add filer"
          : "Upgrade to Start"
        : desk === "payroll"
          ? entitlements.modules.includes("payroll")
            ? "Add filer"
            : "Upgrade to Start"
          : entitlements.hasAnyPaid
            ? "Add filer"
            : "Upgrade to Start";

  const singleUserAddHref =
    desk === "vat" && !entitlements.modules.includes("vat")
      ? "/pricing#vat"
      : desk === "ct600" && !entitlements.modules.includes("corporation_tax")
        ? "/pricing#ct600"
        : desk === "payroll" && !entitlements.modules.includes("payroll")
          ? "/pricing#payroll"
          : addClientHref;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {!isSingleUser && !isNativeApp ? (
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
              Practice
            </p>
          ) : null}
          <h1 className="display mt-1 text-3xl text-ink sm:text-4xl md:text-5xl">
            {desk === "all" && isSingleUser ? "Filer" : meta.title}
          </h1>
          {!isNativeApp ? (
            <p className="mt-1 hidden text-ink-soft md:block">
              {isSingleUser ? singleUserSubtitle : meta.subtitle}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {showCompaniesHouseRefresh && !isSingleUser && !isNativeApp ? (
            <span className="hidden md:inline-flex">
              <RefreshCompaniesHouseButton />
            </span>
          ) : null}
          {!isSingleUser && !isNativeApp ? (
            <>
              <Link
                href={bulkEmailHref}
                className="btn btn-secondary hidden md:inline-flex"
              >
                Bulk email
              </Link>
              <Link
                href="/clients/import"
                className="btn btn-secondary hidden md:inline-flex"
              >
                Import Excel
              </Link>
            </>
          ) : null}
          <Link
            href={isSingleUser ? singleUserAddHref : addClientHref}
            className="btn btn-primary"
          >
            {isSingleUser ? singleUserAddLabel : "Add client"}
          </Link>
        </div>
      </div>

      {(imported > 0 || skipped > 0) && (
        <div className="rounded-lg border border-sea/30 bg-sea/5 px-4 py-3 text-sm text-ink">
          {imported > 0 && (
            <p>
              Imported <strong>{imported}</strong> client
              {imported === 1 ? "" : "s"}.
            </p>
          )}
          {skipped > 0 && (
            <p className={imported > 0 ? "mt-1 text-ink-soft" : undefined}>
              Skipped <strong>{skipped}</strong> row
              {skipped === 1 ? "" : "s"} already in your practice.
            </p>
          )}
        </div>
      )}

      {desk === "all" && isNativeApp ? (
        <NativeClientsCardsView
          directors={saDesk?.directors ?? []}
          soleTraders={saDesk?.soleTraders ?? []}
          companies={items}
        />
      ) : desk === "all" ? (
        <>
          <div className="md:hidden">
            <NativeClientsCardsView
              directors={saDesk?.directors ?? []}
              soleTraders={saDesk?.soleTraders ?? []}
              companies={items}
            />
          </div>
          <div className="hidden space-y-8 md:block">
          <section className="space-y-3">
            {!isNativeApp ? (
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="display text-2xl text-ink">Self Assessment</h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    People — directors, shareholders and sole traders.
                  </p>
                </div>
                <Link
                  href="/clients?desk=sa"
                  className="text-sm font-semibold text-sea hover:underline"
                >
                  Open SA desk →
                </Link>
              </div>
            ) : null}
            {hasSaPeople && saDesk ? (
              <SaDirectorsList
                directors={saDesk.directors}
                soleTraders={saDesk.soleTraders}
              />
            ) : !isNativeApp ? (
              <div className="panel px-5 py-8 text-center text-sm text-ink-soft">
                No Self Assessment people yet.{" "}
                <Link
                  href="/clients/new?desk=sa"
                  className="font-semibold text-sea hover:underline"
                >
                  Add a person
                </Link>
                .
              </div>
            ) : null}
          </section>

          <section className="space-y-3">
            {!isNativeApp ? (
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="display text-2xl text-ink">Companies</h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    Limited companies — CT600, accounts and Companies House.
                  </p>
                </div>
                <Link
                  href="/clients?desk=ct600"
                  className="text-sm font-semibold text-sea hover:underline"
                >
                  Open CT600 desk →
                </Link>
              </div>
            ) : null}
            {items.length === 0 ? (
              <div className="panel px-5 py-8 text-center text-sm text-ink-soft">
                No limited company clients yet.{" "}
                <Link
                  href="/clients/new"
                  className="font-semibold text-sea hover:underline"
                >
                  Add a company
                </Link>
                .
              </div>
            ) : (
              <ClientsList clients={items} openPath="/corporation-tax" />
            )}
          </section>
          </div>
        </>
      ) : desk === "payroll" ? (
        !payrollItems || payrollItems.length === 0 ? (
          <div className="panel px-5 py-10 text-center text-sm text-ink-soft">
            {meta.empty}{" "}
            <Link
              href={addClientHref}
              className="font-semibold text-sea hover:underline"
            >
              Add a client
            </Link>
            .
          </div>
        ) : (
          <PayrollClientsList clients={payrollItems} />
        )
      ) : desk === "vat" ? (
        !vatItems || vatItems.length === 0 ? (
          <div className="panel px-5 py-10 text-center text-sm text-ink-soft">
            {meta.empty}{" "}
            <Link
              href={addClientHref}
              className="font-semibold text-sea hover:underline"
            >
              Add a client
            </Link>
            .
          </div>
        ) : (
          <VatClientsList clients={vatItems} />
        )
      ) : desk === "ct600" ? (
        !ctItems || ctItems.length === 0 ? (
          <div className="panel px-5 py-10 text-center text-sm text-ink-soft">
            {meta.empty}{" "}
            <Link
              href={addClientHref}
              className="font-semibold text-sea hover:underline"
            >
              Add a client
            </Link>
            .
          </div>
        ) : (
          <CtClientsList clients={ctItems} />
        )
      ) : items.length === 0 ? (
        <div className="panel px-5 py-10 text-center text-sm text-ink-soft">
          {meta.empty}{" "}
          <Link
            href={addClientHref}
            className="font-semibold text-sea hover:underline"
          >
            Add a client
          </Link>
          .
        </div>
      ) : (
        <ClientsList clients={items} openPath="" />
      )}
    </div>
  );
}
