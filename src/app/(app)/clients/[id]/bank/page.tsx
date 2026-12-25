import { listClientDocuments } from "@/server/actions/documents";
import { BooksDocumentsWorkspace } from "@/components/forms/books-documents-workspace";
import { ClientDeskWorklogs } from "@/components/client-desk-worklogs";
import { loadClientPage } from "@/server/clients/resolve-client-page";
import { getPracticeEntitlements } from "@/server/actions/account";
import { BOOKS_DESKS, type BooksDesk } from "@/lib/bank/books-desk-docs";

export default async function ClientBankPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: ref } = await params;
  const [{ slug, clientId }, entitlements] = await Promise.all([
    loadClientPage(ref, "bank"),
    getPracticeEntitlements().catch(() => null),
  ]);
  const documents = await listClientDocuments(clientId).catch(() => []);

  const modules = entitlements?.modules ?? [];
  const isPracticeDesk = modules.includes("practice_desk");
  const visibleDesks: BooksDesk[] = isPracticeDesk
    ? [...BOOKS_DESKS]
    : (() => {
        const filtered: BooksDesk[] = [];
        if (modules.includes("self_assessment")) filtered.push("self_assessment");
        if (modules.includes("vat")) filtered.push("vat");
        if (modules.includes("corporation_tax")) filtered.push("corporation_tax");
        return filtered.length > 0 ? filtered : ["self_assessment"];
      })();

  return (
    <div>
      <BooksDocumentsWorkspace
        clientId={clientId}
        clientSlug={slug}
        desks={visibleDesks}
        documents={documents.map((d) => ({
          id: String(d.id),
          filename: String(d.filename),
          blobUrl: String(d.blobUrl),
          contentType: String(d.contentType),
          sizeBytes: Number(d.sizeBytes),
          createdAt:
            typeof d.createdAt === "string"
              ? d.createdAt
              : d.createdAt.toISOString(),
          category: String(d.category),
        }))}
      />
      <ClientDeskWorklogs clientId={clientId} desk="books" />
    </div>
  );
}
