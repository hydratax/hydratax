import { listClients } from "@/server/actions/clients";
import { listPracticeDirectors } from "@/server/actions/sa-directors";
import { clientSlugFor } from "@/lib/client-slug";

type ClientRow = Awaited<ReturnType<typeof listClients>>[number];

/**
 * Directors + sole traders/partners for SA desk cards.
 * Avoids per-client SA100 return fetches (N+1) that made the dashboard crawl.
 */
export async function loadSaDeskRows(clients: ClientRow[]) {
  const { filingSaTaxYear, saFilingUrgency } = await import(
    "@/lib/sa-tax-year"
  );
  const { normalizeWorkStage } = await import("@/lib/client-work-stage");
  const peers = clients.map((c) => ({ id: c.id, name: c.name }));
  const filingYear = filingSaTaxYear();

  const soleBase = clients
    .filter((c) => c.type === "sole_trader" || c.type === "partnership")
    .map((c) => ({
      id: c.id,
      slug: clientSlugFor({ id: c.id, name: c.name }, peers),
      name: c.name,
      type: c.type,
      utr: c.utr,
      nino: c.nino,
      contactPhone: c.contactPhone ?? null,
      address: c.address ?? null,
      dateOfBirth:
        c.deskProfile?.saTaxpayers?.find((person) => person.dateOfBirth?.trim())
          ?.dateOfBirth ?? null,
      workStage: normalizeWorkStage(c.deskProfile?.workStage),
      customStatus: c.deskProfile?.customStatuses?.sa ?? null,
    }));

  // Directors are derived from the already-loaded client list (cached) — no
  // extra email-count query on the dashboard hot path.
  const directorsRaw = await listPracticeDirectors().catch(() => []);

  const directors = directorsRaw.map((d) => {
    const home = clients.find((c) => c.id === d.homeClientId);
    return {
      ...d,
      workStage: normalizeWorkStage(home?.deskProfile?.workStage),
      customStatus: home?.deskProfile?.customStatuses?.sa ?? null,
      emailCount: 0,
    };
  });

  const soleTraders = soleBase.map((c) => {
    const status =
      c.workStage === "submitted"
        ? ("accepted" as const)
        : c.workStage === "drafted" ||
            c.workStage === "in_progress" ||
            c.workStage === "completed" ||
            c.workStage === "sent_for_approval"
          ? ("draft" as const)
          : ("none" as const);
    return {
      ...c,
      emailCount: 0,
      filing: {
        taxYear: filingYear.label,
        filingDue: filingYear.filingDue,
        status,
        urgency: saFilingUrgency(filingYear, status),
      },
    };
  });

  return { directors, soleTraders };
}
