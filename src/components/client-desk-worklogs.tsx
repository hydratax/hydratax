import { ClientWorkingLogs } from "@/components/client-working-logs";
import {
  normalizeWorkStage,
  type ClientWorkDesk,
} from "@/lib/client-work-stage";
import { getClient } from "@/server/actions/clients";
import { listClientEmailLogs } from "@/server/actions/client-communications";
import { listAuditEvents } from "@/server/audit/log";

/** Closed change & activity logs dropdown for any client section page. */
export async function ClientDeskWorklogs({
  clientId,
  desk,
}: {
  clientId: string;
  desk: ClientWorkDesk | "all";
}) {
  const [client, emailLogs, auditEvents] = await Promise.all([
    getClient(clientId).catch(() => null),
    listClientEmailLogs(clientId).catch(() => []),
    listAuditEvents({ clientId, limit: 150 }).catch(() => []),
  ]);
  if (!client) return null;

  const workLog = client.deskProfile?.workLog ?? [];
  const stage = normalizeWorkStage(client.deskProfile?.workStage);

  return (
    <div className="mt-8">
      <ClientWorkingLogs
        desk={desk}
        stage={stage}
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
      />
    </div>
  );
}
