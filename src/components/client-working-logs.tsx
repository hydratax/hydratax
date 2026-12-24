import {
  deskFromAuditEvent,
  deskFromEmailKind,
  formatAuditEventForDesk,
  formatWorkLogWhen,
  workLogMatchesDesk,
  WORK_STAGE_LABEL,
  type ClientWorkDesk,
  type ClientWorkLogEntry,
  type ClientWorkStage,
} from "@/lib/client-work-stage";

type EmailRow = {
  id: string;
  subject: string;
  toEmail: string;
  createdAt: string;
  kind: string;
};

export type AuditLogRow = {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  detail?: unknown;
};

const DESK_TITLE: Record<ClientWorkDesk | "all", string> = {
  all: "Activity & change logs",
  overview: "Activity & change logs",
  accounts: "Accounts Production logs",
  books: "Books & Bank logs",
  sa: "Self Assessment logs",
  ct: "Corporation Tax logs",
  vat: "VAT logs",
  paye: "PAYE logs",
  documents: "Documents logs",
  invoices: "Invoices logs",
  engagement: "Engagement logs",
  aml: "AML logs",
  time_fees: "Time & Fees logs",
  communications: "Communications logs",
  forms: "Forms logs",
  portal: "Client Portal logs",
};

/**
 * Closed dropdown of every change, interaction, and email for this client on this section.
 */
export function ClientWorkingLogs({
  workLog,
  emails,
  auditEvents = [],
  stage,
  desk = "all",
  defaultOpen = false,
}: {
  workLog: ClientWorkLogEntry[];
  emails: EmailRow[];
  auditEvents?: AuditLogRow[];
  stage?: ClientWorkStage;
  /** Filter to one desk area; overview/all show everything. */
  desk?: ClientWorkDesk | "all";
  defaultOpen?: boolean;
}) {
  const showAll = desk === "all" || desk === "overview";
  const scopedLog = showAll
    ? workLog
    : workLog.filter((e) => workLogMatchesDesk(e, desk));
  const scopedEmails = showAll
    ? emails
    : emails.filter((e) => {
        const d = deskFromEmailKind(e.kind);
        if (desk === "communications") return true;
        if (desk === "accounts" && d === "ct") {
          return /account|year.?end|pack/i.test(`${e.kind} ${e.subject}`);
        }
        return d === desk;
      });
  const scopedAudits = showAll
    ? auditEvents
    : auditEvents.filter((ev) => {
        const d = deskFromAuditEvent(ev.action, ev.entityType);
        if (d === desk) return true;
        // Accounts Production also shows bank/CT-accounts links when relevant
        if (desk === "accounts" && ev.action === "ct600.connect_accounts") {
          return true;
        }
        return false;
      });

  const merged: Array<{
    id: string;
    at: string;
    label: string;
    detail?: string;
    kind: string;
  }> = [
    ...scopedLog.map((e) => ({
      id: e.id,
      at: e.at,
      label: e.label,
      detail: e.detail,
      kind: e.kind,
    })),
    ...scopedAudits.map((ev) => {
      const formatted = formatAuditEventForDesk(
        ev.action,
        ev.entityType,
        ev.detail,
      );
      return {
        id: `audit-${ev.id}`,
        at: ev.createdAt,
        label: formatted.label,
        detail: formatted.detail,
        kind: "change",
      };
    }),
    ...scopedEmails
      .filter(
        (e) =>
          !scopedLog.some(
            (w) =>
              w.kind === "email" &&
              w.label.includes(e.subject) &&
              Math.abs(
                new Date(w.at).getTime() - new Date(e.createdAt).getTime(),
              ) < 60_000,
          ),
      )
      .map((e) => ({
        id: `email-${e.id}`,
        at: e.createdAt,
        label: `Email sent — ${e.subject}`,
        detail: `To ${e.toEmail}${
          e.kind.toLowerCase().includes("bulk") ? " · Bulk" : ""
        }`,
        kind: "email",
      })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const title = DESK_TITLE[desk];
  const count = merged.length;

  return (
    <details
      className="panel group overflow-hidden"
      {...(defaultOpen ? { open: true } : {})}
    >
      <summary className="cursor-pointer list-none border-b border-line bg-sand/60 px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="display text-2xl text-ink">{title}</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {stage ? `${WORK_STAGE_LABEL[stage]} · ` : ""}
              {count} entr{count === 1 ? "y" : "ies"}
            </p>
          </div>
          <span
            className="text-xl leading-none text-ink transition group-open:rotate-180"
            aria-hidden
          >
            ▾
          </span>
        </div>
      </summary>
      {count === 0 ? (
        <p className="p-5 text-sm text-ink-soft">No logs recorded yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {merged.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-semibold text-ink">{row.label}</p>
                {row.detail ? (
                  <p className="mt-0.5 text-xs text-ink-soft">{row.detail}</p>
                ) : null}
              </div>
              <time
                dateTime={row.at}
                className="mono shrink-0 text-xs text-ink-soft"
              >
                {formatWorkLogWhen(row.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
