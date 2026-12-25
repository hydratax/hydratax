import Link from "next/link";
import { redirect } from "next/navigation";
import { listSaSubmissions } from "@/server/actions/self-assessment";
import {
  getSa100Draft,
  isSa100BlankStart,
} from "@/server/actions/sa100";
import { listSaTaxpayers } from "@/server/actions/sa-taxpayers";
import { listClientDocuments } from "@/server/actions/documents";
import { listBankTransactions } from "@/server/actions/bank";
import { listCustomBankCategories } from "@/server/actions/custom-categories";
import {
  getDirectorWorkspace,
  listPracticeDirectors,
  loadPersonUnifiedSaRecords,
} from "@/server/actions/sa-directors";
import { SaFilingForm } from "@/components/forms/sa-filing-form";
import { Sa100Wizard } from "@/components/forms/sa100-wizard";
import { SaTaxpayerManager } from "@/components/forms/sa-taxpayer-manager";
import { SaPersonalBooks } from "@/components/forms/sa-personal-books";
import { SaDirectorIncomeDesk } from "@/components/forms/sa-director-income-desk";
import { SaPersonProfile } from "@/components/forms/sa-person-profile";
import { SaTaxYearWorkspace } from "@/components/forms/sa-tax-year-workspace";
import { ModuleAuthorisationButton } from "@/components/forms/module-authorisation-button";
import { ClientDeskWorklogs } from "@/components/client-desk-worklogs";
import { AbbrInfo } from "@/components/desk/abbr-info";
import { money } from "@/lib/format";
import {
  normalizePersonName,
  personKeyFromParam,
  personKeySlug,
  roleFromCompanyLinks,
  saIdentifiersComplete,
  saIdentifiersMissing,
} from "@/lib/sa-taxpayer";
import { accumulateSa100FromIncome } from "@/lib/sa-income";
import { filingSaTaxYear, parseSaTaxYearLabel } from "@/lib/sa-tax-year";
import { loadClientPage } from "@/server/clients/resolve-client-page";
import { requireModule } from "@/server/auth/session";
import { getPracticeEntitlements } from "@/server/actions/account";

export default async function SelfAssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ person?: string; year?: string; manage?: string }>;
}) {
  await requireModule("self_assessment");
  const { id: ref } = await params;
  const sp = (await searchParams) ?? {};
  const { client, slug, clientId } = await loadClientPage(ref, "self-assessment");
  const isLimited = client.type === "limited_company";
  const filingYear = filingSaTaxYear();
  const yearParam = sp.year?.trim() || "";
  const managePeople = sp.manage === "1" || sp.manage === "true";
  const activeYear =
    (yearParam && parseSaTaxYearLabel(yearParam)?.label) || filingYear.label;

  const [taxpayers, documents, submissions, allPracticeDirectors, entitlements] =
    await Promise.all([
      listSaTaxpayers(clientId),
      listClientDocuments(clientId).catch(() => []),
      listSaSubmissions(clientId).catch(() => []),
      listPracticeDirectors().catch(() => []),
      getPracticeEntitlements().catch(() => null),
    ]);
  const maxPeople = entitlements?.maxClients ?? null;

  // On a company desk, only people linked to this company.
  const practiceDirectors = isLimited
    ? allPracticeDirectors.filter((d) =>
        d.companies.some((c) => c.clientId === clientId),
      )
    : allPracticeDirectors;

  const personParam = sp.person?.trim() || "";
  const personWant = personParam ? personKeyFromParam(personParam) : "";
  const matchedDirector =
    practiceDirectors.find((d) => d.key === personWant || d.key === personParam) ||
    practiceDirectors.find(
      (d) => normalizePersonName(d.fullName) === personWant,
    ) ||
    practiceDirectors.find((d) => d.taxpayer?.id === personParam) ||
    null;

  // Directors / shareholders open on the personal SA desk, not the company tabs.
  if (isLimited && matchedDirector) {
    const yearQs = yearParam
      ? `?year=${encodeURIComponent(activeYear)}`
      : "";
    redirect(
      `/self-assessment/${personKeySlug(matchedDirector.key)}${yearQs}`,
    );
  }

  const workspace = matchedDirector
    ? await getDirectorWorkspace({
        homeClientId: matchedDirector.homeClientId,
        personKey: matchedDirector.key,
      }).catch(() => null)
    : null;

  /** Company with several people — wait for an explicit pick before showing SA detail. */
  const mustPickPerson =
    isLimited && practiceDirectors.length > 1 && !matchedDirector && !personParam;

  const selected = mustPickPerson
    ? null
    : workspace?.taxpayer ??
      taxpayers.find((t) => t.id === personParam) ??
      (practiceDirectors.length <= 1 ? taxpayers[0] ?? null : null);

  const selectedId = selected?.id ?? null;

  const saClientId = workspace?.person.homeClientId ?? clientId;
  const [directDraft, unifiedSa, bankTxs, customCats, blankStart] =
    selected
      ? await Promise.all([
          getSa100Draft(saClientId, activeYear, selected.id).catch(() => null),
          loadPersonUnifiedSaRecords({
            personKey:
              workspace?.person.key || normalizePersonName(selected.fullName),
            fullName: selected.fullName,
            primaryClientId: saClientId,
            primaryTaxpayerId: selected.id,
            linkedCompanyClientIds:
              workspace?.person.companies.map((c) => c.clientId) ?? [clientId],
            nino: selected.nino || client.nino,
            utr: selected.utr || client.utr,
          }),
          listBankTransactions(saClientId).catch(() => []),
          listCustomBankCategories().catch(() => []),
          isSa100BlankStart(saClientId, activeYear, selected.id).catch(
            () => false,
          ),
        ])
      : [
          null,
          { returns: [], filedDocs: [], linkedClientIds: [], knownTaxpayerIds: [] },
          [] as Awaited<ReturnType<typeof listBankTransactions>>,
          [] as Awaited<ReturnType<typeof listCustomBankCategories>>,
          false,
        ];
  const sa100Returns = unifiedSa.returns;
  const saFiledDocs = unifiedSa.filedDocs;
  const sa100Draft =
    directDraft ??
    sa100Returns.find(
      (r) => r.taxYear === activeYear && (Number(r.amendmentIndex) || 0) === 0,
    ) ??
    null;

  const accumulated =
    selected && (sa100Draft || !blankStart)
      ? accumulateSa100FromIncome(selected, {
          ...(sa100Draft?.draft ?? {}),
          taxYear: activeYear,
        })
      : null;

  const yearHrefBase = matchedDirector
    ? `/clients/${slug}/self-assessment?person=${encodeURIComponent(matchedDirector.key)}`
    : `/clients/${slug}/self-assessment`;

  const canSyncFromCh = Boolean(
    isLimited &&
      ((client.companiesHouse?.directors?.length ?? 0) > 0 ||
        (client.companiesHouse?.pscs?.length ?? 0) > 0),
  );

  const isSingleUser = !(entitlements?.modules.includes("practice_desk") ?? false);

  return (
    <div className="space-y-8">
      {!isSingleUser ? (
        <ModuleAuthorisationButton
          clientId={clientId}
          service="mtd_it"
          record={client.deskProfile?.agentAuthorisations?.mtd_it}
          nino={client.nino}
        />
      ) : null}
      {!matchedDirector ? (
        <div>
          <h1 className="display text-3xl text-ink md:text-4xl">
            Self Assessment
          </h1>
          <p className="mt-1 inline-flex flex-wrap items-center gap-1 text-sm text-ink-soft">
            Tax year 2025–26 ·
            <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
              SA100
              <AbbrInfo code="SA100" />
            </span>
          </p>
        </div>
      ) : null}

      {/* Person picker when no person is open — required when multiple directors/PSCs */}
      {!matchedDirector && isLimited && practiceDirectors.length > 0 ? (
        <section className="space-y-3">
          {mustPickPerson ? (
            <p className="text-sm text-ink-soft">
              This company has {practiceDirectors.length} people. Select one to
              open their identifiers, income and SA100.
            </p>
          ) : null}
          <ul className="grid gap-2 sm:grid-cols-2">
            {practiceDirectors.map((d) => (
              <li key={d.key}>
                <Link
                  href={`/self-assessment/${personKeySlug(d.key)}`}
                  className="panel panel-interactive block p-4"
                >
                  <p className="font-semibold text-ink">{d.fullName}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Person manager: empty desk, or explicit ?manage=1 — hidden while filing. */}
      {!yearParam &&
      !matchedDirector &&
      (!isLimited || practiceDirectors.length === 0) &&
      (!selected || managePeople) ? (
        <SaTaxpayerManager
          clientId={clientId}
          clientSlug={slug}
          taxpayers={taxpayers}
          selectedId={selectedId}
          isLimitedCompany={isLimited}
          canSyncFromCh={canSyncFromCh}
          maxPeople={maxPeople}
        />
      ) : null}

      {!selected ? (
        <div className="panel p-5 text-ink-soft">
          Select a person above to open their SA100 return.
        </div>
      ) : (
        <>
          {!yearParam && !managePeople ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {taxpayers.length > 1 ? (
                <ul className="flex flex-wrap gap-2">
                  {taxpayers.map((t) => (
                    <li key={t.id}>
                      <Link
                        href={`/clients/${slug}/self-assessment?person=${encodeURIComponent(t.id)}`}
                        className={`rounded-full border px-3 py-1 text-sm ${
                          t.id === selected.id
                            ? "border-sea bg-sea/10 font-semibold text-ink"
                            : "border-line text-ink-soft hover:border-sea/40"
                        }`}
                      >
                        {t.fullName}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <span />
              )}
              <Link
                href={`/clients/${slug}/self-assessment?person=${encodeURIComponent(selected.id)}&manage=1`}
                className="text-xs font-semibold text-sea hover:underline"
              >
                Manage people
              </Link>
            </div>
          ) : null}

          {/* Identifiers on overview, or while filing if still incomplete. */}
          {!yearParam || !saIdentifiersComplete(selected) ? (
            <div data-tour="sa-person-profile">
              <SaPersonProfile
                key={`${selected.id}-profile`}
                clientId={saClientId}
                taxpayer={selected}
                lockedRole={
                  workspace
                    ? roleFromCompanyLinks({
                        directorOf: workspace.person.directorOf,
                        shareholderOf: workspace.person.shareholderOf,
                      })
                    : undefined
                }
              />
            </div>
          ) : null}

          {!yearParam && !isSingleUser ? (
            workspace ? (
              <SaDirectorIncomeDesk
                key={selected.id}
                homeClientId={workspace.person.homeClientId}
                person={workspace.person}
                initialTaxpayer={workspace.taxpayer}
                taxYear={activeYear}
              />
            ) : (
              <SaDirectorIncomeDesk
                key={selected.id}
                homeClientId={saClientId}
                person={{
                  key: normalizePersonName(selected.fullName),
                  fullName: selected.fullName,
                  companies: [],
                  directorOf: 0,
                  shareholderOf: 0,
                  taxpayer: selected,
                  homeClientId: saClientId,
                  homeSlug: slug,
                  filing: {
                    taxYear: activeYear,
                    filingDue: filingYear.filingDue,
                    status: "none",
                    urgency: "unknown",
                  },
                }}
                initialTaxpayer={selected}
                taxYear={activeYear}
              />
            )
          ) : null}

          <div data-tour="sa-tax-years">
          <SaTaxYearWorkspace
            baseHref={yearHrefBase}
            activeYear={yearParam ? activeYear : null}
            returns={sa100Returns.map((r) => ({
              id: r.id,
              clientId: r.clientId,
              taxYear: r.taxYear,
              status: r.status,
              locked: r.locked,
              amendmentIndex: r.amendmentIndex,
              hmrcCorrelationId: r.hmrcCorrelationId,
              submittedAt: r.submittedAt,
            }))}
            filedDocs={saFiledDocs}
            clientId={saClientId}
            taxpayerId={selected.id}
            clientName={selected.fullName}
            contactEmail={selected.email || client.contactEmail || null}
            identifiersReady={saIdentifiersComplete(selected)}
            identifiersMissing={saIdentifiersMissing(selected)}
          >
            {sa100Draft ||
            !sa100Returns.some(
              (r) =>
                r.taxYear === activeYear &&
                (r.status === "submitted" || r.status === "accepted"),
            ) ? (
              <Sa100Wizard
                key={`${selected.id}-sa100-${activeYear}-${sa100Draft?.id ?? "new"}`}
                clientId={saClientId}
                clientName={selected.fullName}
                contactEmail={selected.email || client.contactEmail || null}
                utr={selected.utr}
                nino={selected.nino}
                taxpayerId={selected.id}
                companyName={isLimited ? client.name : null}
                taxYear={activeYear}
                bankUploadHref={`${yearHrefBase}#sa-bank-upload`}
                initialReturnId={sa100Draft?.id ?? null}
                initial={{
                  ...(sa100Draft
                    ? accumulated
                    : blankStart || !accumulated
                      ? {
                          taxYear: activeYear,
                          utr: selected.utr,
                          nino: selected.nino,
                        }
                      : accumulated),
                  phone: selected.phone || accumulated?.phone || "",
                  email: selected.email || "",
                  dateOfBirth:
                    selected.dateOfBirth || accumulated?.dateOfBirth || "",
                }}
              />
            ) : (
              <div className="panel p-4 text-sm text-ink-soft">
                This tax year is submitted. Use Amend Return for a new copy, or
                View SA100 / SA302 from the year actions menu.
                {sa100Returns.find(
                  (r) =>
                    r.taxYear === activeYear &&
                    (r.status === "submitted" || r.status === "accepted"),
                )?.hmrcCorrelationId ? (
                  <p className="mt-2 figures font-semibold text-ink">
                    Submission number{" "}
                    {
                      sa100Returns.find(
                        (r) =>
                          r.taxYear === activeYear &&
                          (r.status === "submitted" ||
                            r.status === "accepted"),
                      )?.hmrcCorrelationId
                    }
                  </p>
                ) : null}
              </div>
            )}
          </SaTaxYearWorkspace>
          </div>

          {/* Hide books / MTD while the SA100 for a chosen tax year is open. */}
          {!yearParam ? (
            <>
              <div id="sa-bank-upload" data-tour="sa-bank-upload" className="scroll-mt-24">
              <SaPersonalBooks
                clientId={saClientId}
                taxpayerId={selected.id}
                taxpayerName={selected.fullName}
                occupation={selected.occupation ?? ""}
                clientEmail={selected.email || null}
                hasRental={(selected.otherIncomes ?? []).some(
                  (o) => o.kind === "rental",
                )}
                hasEmployment={(selected.companyIncomes ?? []).some(
                  (c) => c.payePay > 0 || c.payeTax > 0,
                )}
                hasSelfEmployment={
                  Boolean(selected.tradingAs?.trim()) ||
                  (selected.otherIncomes ?? []).some(
                    (o) =>
                      o.kind === "self_employment" || o.kind === "taxi",
                  ) ||
                  !(selected.otherIncomes ?? []).some((o) => o.kind === "rental")
                }
                documents={documents.map((d) => ({
                  id: d.id,
                  filename: d.filename,
                  category: d.category,
                  sizeBytes: d.sizeBytes,
                  blobUrl: d.blobUrl,
                  createdAt:
                    typeof d.createdAt === "string"
                      ? d.createdAt
                      : new Date(d.createdAt).toISOString(),
                }))}
                transactions={bankTxs.map((t) => ({
                  id: t.id,
                  dated: t.dated,
                  description: t.description,
                  amountPence: t.amountPence,
                  category: t.category,
                  confidence: t.confidence,
                }))}
                customCategories={customCats.map((c) => ({
                  id: c.id,
                  label: c.label,
                }))}
              />
              </div>

              {!isLimited ? (
                <section className="grid gap-6 lg:grid-cols-2">
                  <div className="panel p-5">
                    <h2 className="display text-2xl">MTD quarterly update</h2>
                    <div className="mt-4">
                      <SaFilingForm clientId={clientId} />
                    </div>
                  </div>
                  <div className="panel p-5">
                    <h2 className="display text-2xl">Quarterly submissions</h2>
                    <ul className="mt-3 divide-y divide-line text-sm">
                      {submissions.length === 0 && (
                        <li className="py-3 text-ink-soft">
                          No quarterly updates yet.
                        </li>
                      )}
                      {submissions.map((s) => (
                        <li key={String(s.id)} className="py-2">
                          <div className="flex justify-between">
                            <span className="font-semibold">
                              {String(s.taxYear)}
                            </span>
                            <span className="badge badge-ok">
                              {String(s.status)}
                            </span>
                          </div>
                          <p className="mono text-ink-soft">
                            Turnover {money(Number(s.turnoverPence))} · Expenses{" "}
                            {money(Number(s.expensesPence))}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </>
      )}
      <ClientDeskWorklogs
        clientId={selected ? saClientId : clientId}
        desk="sa"
      />
    </div>
  );
}
