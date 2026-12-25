import { notFound } from "next/navigation";
import { DeskStatusButton } from "@/components/desk-status-button";
import {
  SA_DESK_FILTERS,
  mergeSaWorkStage,
  normalizeWorkStage,
  saDeskFilterFromStage,
} from "@/lib/client-work-stage";
import {
  getSa100Draft,
  isSa100BlankStart,
} from "@/server/actions/sa100";
import {
  getDirectorWorkspace,
  listPracticeDirectors,
  loadPersonUnifiedSaRecords,
} from "@/server/actions/sa-directors";
import { listClientDocuments } from "@/server/actions/documents";
import { listBankTransactions } from "@/server/actions/bank";
import { listCustomBankCategories } from "@/server/actions/custom-categories";
import { getClient } from "@/server/actions/clients";
import { Sa100Wizard } from "@/components/forms/sa100-wizard";
import { SaPersonalBooks } from "@/components/forms/sa-personal-books";
import { SaDirectorIncomeDesk } from "@/components/forms/sa-director-income-desk";
import { SaPersonProfile } from "@/components/forms/sa-person-profile";
import { SaTaxYearWorkspace } from "@/components/forms/sa-tax-year-workspace";
import { ClientDeskWorklogs } from "@/components/client-desk-worklogs";
import {
  personKeyFromParam,
  personKeySlug,
  roleFromCompanyLinks,
  saIdentifiersComplete,
  saIdentifiersMissing,
} from "@/lib/sa-taxpayer";
import { accumulateSa100FromIncome } from "@/lib/sa-income";
import { filingSaTaxYear, parseSaTaxYearLabel } from "@/lib/sa-tax-year";
import { requireModule } from "@/server/auth/session";

export default async function PersonSelfAssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ personKey: string }>;
  searchParams?: Promise<{ year?: string; ar?: string }>;
}) {
  await requireModule("self_assessment");
  const { personKey: rawKey } = await params;
  const sp = (await searchParams) ?? {};
  const personKey = personKeyFromParam(rawKey);
  if (!personKey) notFound();

  const filingYear = filingSaTaxYear();
  const yearParam = sp.year?.trim() || "";
  const activeYear =
    (yearParam && parseSaTaxYearLabel(yearParam)?.label) || filingYear.label;
  const activeAmendmentIndex = Math.min(
    5,
    Math.max(0, Math.floor(Number(sp.ar) || 0)),
  );

  const directors = await listPracticeDirectors();
  const person =
    directors.find((d) => d.key === personKey) ||
    directors.find((d) => personKeyFromParam(d.key) === personKey) ||
    null;
  if (!person) notFound();

  const workspace = await getDirectorWorkspace({
    homeClientId: person.homeClientId,
    personKey: person.key,
  });
  if (!workspace?.taxpayer) notFound();

  const selected = workspace.taxpayer;
  const saClientId = workspace.person.homeClientId;
  const homeClient = await getClient(saClientId).catch(() => null);

  const [
    directDraft,
    unifiedSa,
    documents,
    bankTxs,
    customCats,
    blankStart,
  ] = await Promise.all([
    getSa100Draft(
      saClientId,
      activeYear,
      selected.id,
      activeAmendmentIndex,
    ).catch(() => null),
    loadPersonUnifiedSaRecords({
      personKey: person.key,
      fullName: selected.fullName,
      primaryClientId: saClientId,
      primaryTaxpayerId: selected.id,
      linkedCompanyClientIds: workspace.person.companies.map((c) => c.clientId),
      nino: selected.nino,
      utr: selected.utr,
    }),
    listClientDocuments(saClientId).catch(() => []),
    listBankTransactions(saClientId).catch(() => []),
    listCustomBankCategories().catch(() => []),
    isSa100BlankStart(saClientId, activeYear, selected.id).catch(() => false),
  ]);

  const sa100Returns = unifiedSa.returns;
  const saFiledDocs = unifiedSa.filedDocs;
  const activeUnifiedReturn =
    sa100Returns.find(
      (r) =>
        r.taxYear === activeYear &&
        (Number(r.amendmentIndex) || 0) === activeAmendmentIndex,
    ) ?? null;
  const sa100Draft = directDraft ?? activeUnifiedReturn;
  const wizardClientId = sa100Draft?.clientId ?? saClientId;
  const wizardTaxpayerId = sa100Draft?.taxpayerId ?? selected.id;

  // After delete, do not re-seed SA100 boxes from income desk figures.
  const accumulated =
    sa100Draft || !blankStart
      ? accumulateSa100FromIncome(selected, {
          ...(sa100Draft?.draft ?? {}),
          taxYear: activeYear,
        })
      : null;

  const yearHrefBase = `/self-assessment/${personKeySlug(person.key)}`;
  const filingStatus =
    sa100Returns.find(
      (r) =>
        r.taxYear === activeYear &&
        (Number(r.amendmentIndex) || 0) === activeAmendmentIndex,
    )?.status ??
    sa100Draft?.status ??
    null;
  const deskStage = saDeskFilterFromStage(
    mergeSaWorkStage(
      normalizeWorkStage(homeClient?.deskProfile?.workStage),
      filingStatus,
    ),
    filingStatus,
  );
  const statusOptions = SA_DESK_FILTERS.filter((f) => f.id !== "all").map(
    (f) => ({ id: f.id, label: f.label }),
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
            Self Assessment
          </p>
          <h1 className="display mt-1 text-4xl text-ink md:text-5xl">
            {selected.fullName}
          </h1>
        </div>
        <DeskStatusButton
          clientId={saClientId}
          desk="sa"
          options={statusOptions}
          value={deskStage}
          className="[&_button]:rounded-lg [&_button]:border [&_button]:border-line [&_button]:bg-sand/40 [&_button]:px-3 [&_button]:py-2 [&_button]:text-sm [&_button]:font-semibold [&_button]:text-ink"
        />
      </div>

      {(!yearParam || !saIdentifiersComplete(selected)) ? (
        <SaPersonProfile
          key={`${selected.id}-profile`}
          clientId={saClientId}
          taxpayer={selected}
          lockedRole={roleFromCompanyLinks({
            directorOf: workspace.person.directorOf,
            shareholderOf: workspace.person.shareholderOf,
          })}
        />
      ) : null}

      {!yearParam ? (
        <SaDirectorIncomeDesk
          key={selected.id}
          homeClientId={workspace.person.homeClientId}
          person={workspace.person}
          initialTaxpayer={workspace.taxpayer}
          taxYear={activeYear}
        />
      ) : null}

      <SaTaxYearWorkspace
        baseHref={yearHrefBase}
        activeYear={yearParam ? activeYear : null}
        activeAmendmentIndex={activeAmendmentIndex}
        returns={sa100Returns.map((r) => ({
          id: r.id,
          clientId: r.clientId,
          taxYear: r.taxYear,
          status: r.status,
          amendmentIndex: r.amendmentIndex ?? 0,
          amendmentOfId: r.amendmentOfId ?? null,
          locked: r.locked ?? false,
          hmrcCorrelationId: r.hmrcCorrelationId,
          submittedAt: r.submittedAt,
        }))}
        filedDocs={saFiledDocs}
        clientId={saClientId}
        taxpayerId={selected.id}
        clientName={selected.fullName}
        contactEmail={selected.email || homeClient?.contactEmail || null}
        identifiersReady={saIdentifiersComplete(selected)}
        identifiersMissing={saIdentifiersMissing(selected)}
      >
        <Sa100Wizard
          key={`${selected.id}-sa100-${activeYear}-AR${activeAmendmentIndex}-${sa100Draft?.id ?? "new"}`}
          clientId={wizardClientId}
          clientName={selected.fullName}
          contactEmail={selected.email || homeClient?.contactEmail || null}
          utr={selected.utr}
          nino={selected.nino}
          taxpayerId={wizardTaxpayerId}
          companyName={null}
          taxYear={activeYear}
          amendmentIndex={activeAmendmentIndex}
          initialReturnId={sa100Draft?.id ?? null}
          readOnly={Boolean(sa100Draft?.locked)}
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
            dateOfBirth: selected.dateOfBirth || accumulated?.dateOfBirth || "",
          }}
        />
      </SaTaxYearWorkspace>

      {!yearParam ? (
        <SaPersonalBooks
          clientId={saClientId}
          taxpayerId={selected.id}
          taxpayerName={selected.fullName}
          occupation={selected.occupation ?? ""}
          clientEmail={selected.email || null}
          returns={sa100Returns.map((r) => ({
            taxYear: r.taxYear,
            status: r.status,
            amendmentIndex: r.amendmentIndex ?? 0,
            locked: r.locked ?? false,
          }))}
          hasRental={(selected.otherIncomes ?? []).some(
            (o) => o.kind === "rental",
          )}
          hasEmployment={(selected.companyIncomes ?? []).some(
            (c) => c.payePay > 0 || c.payeTax > 0,
          )}
          hasSelfEmployment={
            Boolean(selected.tradingAs?.trim()) ||
            (selected.otherIncomes ?? []).some(
              (o) => o.kind === "self_employment" || o.kind === "taxi",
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
      ) : null}
      <ClientDeskWorklogs clientId={saClientId} desk="sa" />
    </div>
  );
}
