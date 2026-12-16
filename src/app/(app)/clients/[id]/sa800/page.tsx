import Link from "next/link";
import { requireModule } from "@/server/auth/session";
import { loadClientPage } from "@/server/clients/resolve-client-page";
import { getSa800Draft, listSa800Returns } from "@/server/actions/sa800";
import { listBankTransactions } from "@/server/actions/bank";
import { Sa800Wizard } from "@/components/forms/sa800-wizard";
import { Sa800PartnershipProfile } from "@/components/forms/sa800-partnership-profile";
import { Sa800TaxYearWorkspace } from "@/components/forms/sa800-tax-year-workspace";
import { SaBankTaxYearHeads } from "@/components/forms/sa-bank-tax-year-heads";
import { ClientDeskWorklogs } from "@/components/client-desk-worklogs";
import { filingSaTaxYear, parseSaTaxYearLabel } from "@/lib/sa-tax-year";
import { AbbrInfo } from "@/components/desk/abbr-info";

export default async function PartnershipReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  await requireModule("self_assessment");

  const { id: ref } = await params;
  const query = await searchParams;
  const { client, clientId, slug } = await loadClientPage(ref, "sa800");
  const yearParam = query.year?.trim() || "";
  const filingYear = filingSaTaxYear();
  const activeYear =
    (yearParam && parseSaTaxYearLabel(yearParam)?.label) || null;

  if (client.type !== "partnership") {
    return (
      <div className="space-y-3">
        <h1 className="display text-3xl text-ink">Partnership return</h1>
        <p className="max-w-xl text-sm text-ink-soft">
          Open a partnership client for the{" "}
          <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
            SA800
            <AbbrInfo code="SA800" />
          </span>
          . Personal returns stay on{" "}
          <Link
            href={`/clients/${slug}/self-assessment`}
            className="font-semibold text-sea"
          >
            Self Assessment
          </Link>
          .
        </p>
      </div>
    );
  }

  const [history, bankTxs] = await Promise.all([
    listSa800Returns(clientId),
    listBankTransactions(clientId).catch(() => []),
  ]);
  const draft = activeYear
    ? await getSa800Draft(clientId, activeYear)
    : null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display text-3xl text-ink md:text-4xl">
          Partnership return
        </h1>
        <p className="mt-1 inline-flex flex-wrap items-center gap-1 text-sm text-ink-soft">
          Tax year{" "}
          <span className="figures font-semibold text-ink">
            {filingYear.label.replace("-", "–")}
          </span>{" "}
          ·
          <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
            SA<span className="figures">800</span>
            <AbbrInfo code="SA800" />
          </span>
        </p>
      </div>

      {!activeYear ? (
        <Sa800PartnershipProfile
          client={{
            id: clientId,
            name: client.name,
            utr: client.utr,
            address: client.address,
            contactEmail: client.contactEmail,
            contactPhone: client.contactPhone,
          }}
        />
      ) : null}

      <Sa800TaxYearWorkspace
        baseHref={`/clients/${slug}/sa800`}
        activeYear={activeYear}
        clientId={clientId}
        clientName={client.name}
        contactEmail={client.contactEmail}
        returns={history.map((r) => ({
          id: r.id,
          taxYear: r.taxYear,
          status: r.status,
        }))}
      >
        {activeYear ? (
          <Sa800Wizard
            key={activeYear}
            clientId={clientId}
            clientName={client.name}
            partnershipUtr={client.utr ?? ""}
            initial={draft}
            taxYear={activeYear}
          />
        ) : null}
      </Sa800TaxYearWorkspace>

      {!activeYear ? (
        <SaBankTaxYearHeads
          clientId={clientId}
          taxpayerId={clientId}
          clientEmail={client.contactEmail}
          formSignals={{ hasSelfEmployment: true }}
          returns={history.map((r) => ({
            taxYear: r.taxYear,
            status: r.status,
          }))}
          transactions={bankTxs.map((t) => ({
            id: t.id,
            dated: t.dated,
            description: t.description,
            amountPence: t.amountPence,
            category: t.category,
            confidence: t.confidence,
          }))}
        />
      ) : null}

      <ClientDeskWorklogs clientId={clientId} desk="sa" />
    </div>
  );
}
