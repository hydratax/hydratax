import Link from "next/link";
import { getConnectionStatus } from "@/server/actions/hmrc-connect";
import { listClientInvoices } from "@/server/actions/invoices";
import { requireSession } from "@/server/auth/session";
import type { ClientCompaniesHouseSnapshot } from "@/server/companies-house/enrich-client";
import { canAccessModule } from "@/lib/access";
import {
  formatDueShort,
  urgencyForDueDate,
  type FilingUrgency,
} from "@/lib/filing-due";
import { FileAccountsMenu } from "@/components/file-accounts-menu";
import { YearEndFiledActionsMenu } from "@/components/year-end-actions-menu";
import { InvoiceSummaryCards } from "@/components/forms/invoice-summary-cards";
import { refreshClientCompaniesHouse } from "@/server/actions/clients";
import { listCt600Returns } from "@/server/actions/ct600";
import { loadClientPage } from "@/server/clients/resolve-client-page";
import { listPracticeDirectors } from "@/server/actions/sa-directors";
import { SaOverviewDirectorsCard } from "@/components/forms/sa-overview-directors-card";
import { ClientWorkStagePanel } from "@/components/forms/client-work-stage-panel";
import { ClientWorkingLogs } from "@/components/client-working-logs";
import { ClientEmailsSent } from "@/components/client-emails-sent";
import { listClientEmailLogs } from "@/server/actions/client-communications";
import { listAuditEvents } from "@/server/audit/log";
import { normalizeWorkStage } from "@/lib/client-work-stage";
import {
  addressOverviewLines,
  parseAddressParts,
} from "@/lib/address-parts";
import { AgentAuthorisationPanel } from "@/components/forms/agent-authorisation-panel";
import { AbbrInfo } from "@/components/desk/abbr-info";
import type { DeskAbbrCode } from "@/lib/desk-abbreviations";

function urgencyText(u: FilingUrgency) {
  if (u === "overdue") return "text-danger font-semibold";
  if (u === "due_soon") return "text-violet font-semibold";
  return "font-medium text-ink";
}

function formatDate(iso: string | null | undefined) {
  return formatDueShort(iso) ?? "—";
}

export default async function ClientOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id: ref } = await params;
  const { client, slug, clientId } = await loadClientPage(ref);
  const canInvoices = canAccessModule(session.moduleAccesses, "invoices");
  const isLtd = client.type === "limited_company";
  const [
    connection,
    invoices,
    ct600Returns,
    practiceDirectors,
    emailLogs,
    auditEvents,
  ] = await Promise.all([
    getConnectionStatus(clientId).catch(() => ({
      connected: false,
      hmrcEnv: "sandbox" as const,
      scopes: "",
    })),
    canInvoices
      ? listClientInvoices(clientId).catch(() => [])
      : Promise.resolve([]),
    isLtd ? listCt600Returns(clientId).catch(() => []) : Promise.resolve([]),
    // Ltd overview needs directors for this company; skip practice-wide scan otherwise.
    isLtd ? listPracticeDirectors().catch(() => []) : Promise.resolve([]),
    listClientEmailLogs(clientId).catch(() => []),
    listAuditEvents({ clientId, limit: 150 }).catch(() => []),
  ]);
  const workStage = normalizeWorkStage(client.deskProfile?.workStage);
  const workLog = client.deskProfile?.workLog ?? [];
  const ch =
    ("companiesHouse" in client
      ? (client.companiesHouse as ClientCompaniesHouseSnapshot | null)
      : null) ?? null;
  // Only people linked to THIS company — never the whole practice list.
  const overviewDirectors = isLtd
    ? practiceDirectors.filter((d) =>
        d.companies.some((c) => c.clientId === clientId),
      )
    : [];
  const lastMadeUp = ch?.lastAccountsMadeUpTo ?? null;
  const filedReturn =
    lastMadeUp != null
      ? ct600Returns.find(
          (r) =>
            r.periodEnd === lastMadeUp &&
            ["submitted", "accepted", "ready"].includes(r.status),
        ) ??
        ct600Returns.find((r) => r.periodEnd === lastMadeUp) ??
        null
      : null;

  const vatRegDateDisplay = client.vatRegistrationDate
    ? new Date(`${client.vatRegistrationDate}T12:00:00Z`).toLocaleDateString(
        "en-GB",
        { day: "numeric", month: "short", year: "numeric" },
      )
    : null;
  const addressRaw =
    "address" in client
      ? ((client as { address?: string | null }).address ?? null)
      : null;
  const addressLines = addressOverviewLines(addressRaw);
  const phoneDisplay =
    "contactPhone" in client
      ? ((client as { contactPhone?: string | null }).contactPhone ?? null)
      : null;

  type IdentifierRow = {
    label: string;
    value: string | null | undefined;
    /** Soft text fields — wrap left-aligned, not mono figures */
    soft?: boolean;
    /** Multi-line soft value (e.g. address street / town / postcode) */
    lines?: string[];
    /** Optional desk abbreviation tip next to the label */
    abbr?: DeskAbbrCode;
  };

  const identifiers: IdentifierRow[] = [
    {
      label: "Company number",
      value: client.companyNumber,
    },
    ...(isLtd
      ? [
          {
            label: "Company authentication code",
            value: client.companyAuthCode,
          },
        ]
      : []),
    { label: "UTR", value: client.utr, abbr: "UTR" },
    ...(client.vrn
      ? [
          {
            label: "VAT registration number",
            value: client.vrn,
            abbr: "VRN" as const,
          },
        ]
      : []),
    ...(vatRegDateDisplay
      ? [{ label: "VAT registration date", value: vatRegDateDisplay }]
      : []),
    { label: "PAYE", value: client.payeRef, abbr: "PAYE" },
    {
      label: "Accounts Office",
      value: client.accountsOfficeRef,
    },
    {
      label: "Address",
      value: addressLines[0] ?? null,
      soft: true,
      lines: addressLines.length ? addressLines : undefined,
    },
    { label: "Email", value: client.contactEmail, soft: true },
    { label: "Phone", value: phoneDisplay, soft: true },
  ];

  const idMid = Math.ceil(identifiers.length / 2);
  const identifierCols = [
    identifiers.slice(0, idMid),
    identifiers.slice(idMid),
  ];

  const activeDirectors = Array.isArray(ch?.directors)
    ? ch.directors.filter((d) => d && !d.resignedOn)
    : [];
  const activePscs = Array.isArray(ch?.pscs)
    ? ch.pscs.filter((p) => p && !p.ceasedOn)
    : [];

  const company = client.companyNumber
    ? encodeURIComponent(client.companyNumber)
    : "";
  const csHref = company
    ? `/companies-house/confirmation-statement?company=${company}&clientId=${encodeURIComponent(clientId)}`
    : "/companies-house/confirmation-statement";
  const accountsHref = company
    ? `/companies-house/accounts-ixbrl?company=${company}&clientId=${encodeURIComponent(clientId)}`
    : "/companies-house/accounts-ixbrl";

  const csUrgency = urgencyForDueDate(ch?.confirmationStatementNextDue);
  const accountsUrgency = urgencyForDueDate(ch?.accountsNextDue);

  async function refreshCh() {
    "use server";
    await refreshClientCompaniesHouse(clientId);
  }

  return (
    <div>
      <div className="space-y-6">
        {session.moduleAccess === "full" && session.role !== "readonly" ? (
          <AgentAuthorisationPanel
            clientId={clientId}
            initial={client.deskProfile?.agentAuthorisations ?? {}}
            nino={client.nino}
            vrn={client.vrn}
            postcode={parseAddressParts(addressRaw).postcode}
            payeRef={client.payeRef}
            utr={client.utr}
            isLtd={isLtd}
          />
        ) : null}

        {/* Top: Identifiers + people */}
        <div
          className={
            activeDirectors.length + activePscs.length <= 2
              ? "space-y-6"
              : "grid gap-6 lg:grid-cols-[0.95fr_1.05fr]"
          }
        >
          <div className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="display text-2xl">Identifiers</h2>
              {session.role !== "readonly" && (
                <Link
                  href={`/clients/${slug}/edit`}
                  className="btn btn-secondary text-sm"
                >
                  Edit
                </Link>
              )}
            </div>
            <div className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2">
              {identifierCols.map((col, colIdx) => (
                <dl key={colIdx} className="divide-y divide-line text-sm">
                  {col.map((row) => {
                    const empty = !(row.lines?.length || row.value);
                    return (
                      <div
                        key={row.label}
                        className="flex items-start justify-between gap-x-4 py-1.5"
                      >
                        <dt className="inline-flex shrink-0 items-center gap-1 text-ink-soft">
                          {row.label}
                          {row.abbr ? <AbbrInfo code={row.abbr} /> : null}
                        </dt>
                        <dd
                          className={`min-w-0 text-right font-medium ${
                            row.soft
                              ? "break-words"
                              : "whitespace-nowrap figures tracking-wide"
                          } ${empty ? "text-ink-soft" : "text-ink"}`}
                        >
                          {row.lines?.length ? (
                            <span className="block leading-snug">
                              {row.lines.map((line, i) => (
                                <span key={i} className="block">
                                  {line}
                                </span>
                              ))}
                            </span>
                          ) : (
                            row.value || "—"
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              ))}
            </div>
          </div>

          <div className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="display text-2xl">Directors & shareholders</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  From Companies House officers and PSC register
                </p>
              </div>
              {isLtd && (
                <form action={refreshCh}>
                  <button type="submit" className="btn btn-secondary text-sm">
                    {ch ? "Refresh" : "Fetch from CH"}
                  </button>
                </form>
              )}
            </div>

            {!isLtd && (
              <p className="mt-4 text-sm text-ink-soft">
                Director and PSC cards apply to limited companies.
              </p>
            )}

            {isLtd && !ch && (
              <p className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-3 py-3 text-sm text-danger">
                No Companies House register loaded yet — fetch to show director
                and shareholder name cards.
              </p>
            )}

            {isLtd && ch && (
              <div className="mt-4 space-y-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-soft">
                    Directors ({activeDirectors.length})
                  </p>
                  <ul className="mt-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
                    {activeDirectors.map((d) => (
                      <li
                        key={`${d.name}-${d.appointedOn}`}
                        className="rounded-xl border border-line bg-sand/30 px-3 py-3"
                      >
                        <p className="font-semibold text-ink">{d.name}</p>
                        <p className="mt-0.5 text-xs capitalize text-ink-soft">
                          {d.role?.replace(/_/g, " ") ?? "Director"}
                          {d.appointedOn
                            ? ` · appointed ${formatDate(d.appointedOn)}`
                            : ""}
                        </p>
                        {d.nationality && (
                          <p className="mt-1 text-xs text-ink-soft">
                            {d.nationality}
                          </p>
                        )}
                      </li>
                    ))}
                    {!activeDirectors.length && (
                      <li className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-3 text-sm text-danger">
                        No active directors on the register snapshot.
                      </li>
                    )}
                  </ul>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-soft">
                    Shareholders / PSCs ({activePscs.length})
                  </p>
                  <ul className="mt-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
                    {activePscs.map((p, i) => (
                      <li
                        key={`${p.name ?? "psc"}-${i}`}
                        className="rounded-xl border border-line bg-white px-3 py-3"
                      >
                        <p className="font-semibold text-ink">
                          {p.name ?? "Person with significant control"}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {p.kind?.replace(/-/g, " ") ?? "PSC"}
                          {p.notifiedOn
                            ? ` · notified ${formatDate(p.notifiedOn)}`
                            : ""}
                        </p>
                        {Array.isArray(p.naturesOfControl) &&
                          p.naturesOfControl.length > 0 && (
                          <p className="mt-1 line-clamp-2 text-xs text-ink-soft">
                            {p.naturesOfControl
                              .map((n) => String(n).replace(/-/g, " "))
                              .join("; ")}
                          </p>
                        )}
                      </li>
                    ))}
                    {!activePscs.length && (
                      <li className="text-sm text-ink-soft">
                        No current PSCs on the register (full share allotments
                        are not always in the public API).
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Confirmation statement + Accounts + Self Assessment */}
        {isLtd && session.moduleAccess === "full" && (
          <div className="grid gap-4 lg:grid-cols-3 md:grid-cols-2">
            <SaOverviewDirectorsCard
              clientSlug={slug}
              directors={overviewDirectors}
            />
            <div
              className={`panel flex flex-col p-5 ${
                csUrgency === "overdue"
                  ? "client-card--overdue border-danger/40"
                  : csUrgency === "due_soon"
                    ? "client-card--due-soon"
                    : ""
              }`}
            >
              <h2 className="display text-2xl">Confirmation statement</h2>
              <p className={`mt-2 text-sm ${urgencyText(csUrgency)}`}>
                Due {formatDate(ch?.confirmationStatementNextDue)}
                {csUrgency === "overdue"
                  ? " — overdue"
                  : csUrgency === "due_soon"
                    ? " — due within 30 days"
                    : ""}
              </p>
              <p className="mt-2 text-sm text-ink-soft">
                File CS01 with Companies House. Needs company authentication
                code and each director’s personal code.
              </p>
              {!client.companyNumber && (
                <p className="mt-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
                  Company number missing — add it under Identifiers before
                  filing.
                </p>
              )}
              <div className="mt-auto pt-4">
                <Link href={csHref} className="btn btn-primary w-full text-sm">
                  File confirmation statement
                </Link>
              </div>
            </div>

            <div
              className={`panel flex flex-col p-5 ${
                accountsUrgency === "overdue"
                  ? "client-card--overdue border-danger/40"
                  : accountsUrgency === "due_soon"
                    ? "client-card--due-soon"
                    : ""
              }`}
            >
              <h2 className="display text-2xl">Year-end accounts</h2>
              {filedReturn && lastMadeUp ? (
                <>
                  <p className="mt-2 text-sm font-semibold text-sea">
                    Filed to {formatDate(lastMadeUp)}
                  </p>
                  <p className="mt-2 text-sm text-ink-soft">
                    Next accounts due {formatDate(ch?.accountsNextDue)}
                    {ch?.accountsPeriodEnd
                      ? ` · period end ${formatDate(ch.accountsPeriodEnd)}`
                      : ""}
                    .
                  </p>
                </>
              ) : (
                <>
                  <p className={`mt-2 text-sm ${urgencyText(accountsUrgency)}`}>
                    Due {formatDate(ch?.accountsNextDue)}
                    {accountsUrgency === "overdue"
                      ? " — overdue"
                      : accountsUrgency === "due_soon"
                        ? " — due within 30 days"
                        : ""}
                  </p>
                  <p className="mt-2 text-sm text-ink-soft">
                    File accounts with Companies House
                    {ch?.accountsPeriodEnd
                      ? ` · period end ${formatDate(ch.accountsPeriodEnd)}`
                      : ""}
                    .
                  </p>
                </>
              )}
              {!client.companyNumber && (
                <p className="mt-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
                  Company number missing — add it under Identifiers before
                  filing.
                </p>
              )}
              <div className="mt-auto pt-4">
                {client.companyNumber && filedReturn && lastMadeUp ? (
                  <YearEndFiledActionsMenu
                    label="Filed actions"
                    className="w-full bg-sea text-white hover:bg-sea/90"
                    filed={{
                      clientId,
                      returnId: filedReturn.id,
                      periodStart: filedReturn.periodStart,
                      periodEnd: filedReturn.periodEnd,
                      companyNumber: client.companyNumber,
                      contactEmail: client.contactEmail,
                      companyName: client.name,
                    }}
                  />
                ) : client.companyNumber ? (
                  <FileAccountsMenu
                    clientId={clientId}
                    companyNumber={client.companyNumber}
                    className="w-full bg-sea text-white hover:bg-sea/90"
                  />
                ) : (
                  <Link
                    href={accountsHref}
                    className="btn btn-primary w-full text-sm"
                  >
                    File accounts
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}

        {canAccessModule(session.moduleAccesses, "invoices") && (
          <InvoiceSummaryCards
            clientId={clientId}
            invoices={invoices}
            title="Invoices due"
          />
        )}

        <ClientWorkStagePanel
          clientId={clientId}
          stage={workStage}
          readOnly={session.role === "readonly"}
        />

        <ClientWorkingLogs
          desk="all"
          workLog={workLog}
          auditEvents={auditEvents.map((ev) => ({
            id: String(ev.id),
            action: String(ev.action),
            entityType: String(ev.entityType),
            createdAt:
              ev.createdAt instanceof Date
                ? ev.createdAt.toISOString()
                : String(ev.createdAt),
            detail: ev.detail,
          }))}
          emails={emailLogs.map((l) => ({
            id: l.id,
            subject: l.subject,
            toEmail: l.toEmail,
            createdAt: l.createdAt,
            kind: l.kind,
          }))}
          stage={workStage}
        />

        <ClientEmailsSent
          emails={emailLogs.map((l) => ({
            id: l.id,
            subject: l.subject,
            toEmail: l.toEmail,
            createdAt: l.createdAt,
            kind: l.kind,
            messagePreview: l.messagePreview,
          }))}
        />

      </div>
    </div>
  );
}
