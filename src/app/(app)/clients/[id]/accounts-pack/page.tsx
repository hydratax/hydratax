import Link from "next/link";
import {
  getYearEndAccountsDraftFromBank,
  listBankTransactions,
} from "@/server/actions/bank";
import { getBankLedger, getLivePlFromBank } from "@/server/actions/bank-ledger";
import { listCt600Returns } from "@/server/actions/ct600";
import { emptyBankLedger } from "@/lib/bank-ledger";
import { CtAccountsProduction } from "@/components/forms/ct-accounts-production";
import type { ClientCompaniesHouseSnapshot } from "@/server/companies-house/enrich-client";
import { AccountsPackStatements } from "@/components/forms/accounts-pack-statements";
import { AccountsPackEmailButton } from "@/components/forms/accounts-pack-email-button";
import { ClientDeskWorklogs } from "@/components/client-desk-worklogs";
import { loadClientPage } from "@/server/clients/resolve-client-page";
import {
  formatStatementAmount,
  priorFiguresForStatements,
} from "@/server/accounts/year-end-from-bank";
import {
  companiesHouseAccountsPeriod,
  comparativesHaveFigures,
  listRelevantCorporationTaxPeriods,
} from "@/lib/accounting-periods";
import { comparativesFromCt600Figures } from "@/server/accounts/extract-filed-comparatives";
import { loadPriorYearComparatives } from "@/server/accounts/load-prior-year-comparatives";

function gbp(pence: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(pence / 100);
}

export default async function AccountsPackPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ start?: string; end?: string }>;
}) {
  const { id: ref } = await params;
  const q = await searchParams;
  const { client, slug, clientId } = await loadClientPage(ref, "accounts-pack");
  const ch =
    ("companiesHouse" in client
      ? (client.companiesHouse as ClientCompaniesHouseSnapshot | null)
      : null) ?? null;
  const poa = companiesHouseAccountsPeriod({
    incorporatedOn: ch?.incorporatedOn,
    accountsPeriodEnd: ch?.accountsPeriodEnd,
    lastAccountsMadeUpTo: ch?.lastAccountsMadeUpTo,
  });
  const hasSelectedPeriod = Boolean(
    q.start &&
      q.end &&
      /^\d{4}-\d{2}-\d{2}$/.test(q.start) &&
      /^\d{4}-\d{2}-\d{2}$/.test(q.end),
  );

  const [bankTxs, livePl, ledger, ctReturns] = await Promise.all([
    listBankTransactions(clientId).catch(() => []),
    getLivePlFromBank(clientId).catch(() => null),
    getBankLedger(clientId).catch(() => emptyBankLedger()),
    listCt600Returns(clientId).catch(() => []),
  ]);

  const ctPeriods = listRelevantCorporationTaxPeriods({
    incorporatedOn: ch?.incorporatedOn ?? null,
    accountsPeriodEnd: ch?.accountsPeriodEnd ?? null,
    lastAccountsMadeUpTo: ch?.lastAccountsMadeUpTo ?? null,
  });

  // When no period is explicitly in the URL, automatically pick the active period that has saved bank lines
  let periodStart = hasSelectedPeriod ? q.start! : poa.start;
  let periodEnd = hasSelectedPeriod ? q.end! : poa.end;
  if (!hasSelectedPeriod && bankTxs.length > 0) {
    const candidates = [
      { start: poa.start, end: poa.end },
      ...ctPeriods.map((p) => ({ start: p.start, end: p.end })),
      ...ctReturns.map((r) => ({ start: r.periodStart, end: r.periodEnd })),
    ];
    const best = candidates
      .map((p) => ({
        ...p,
        count: bankTxs.filter((t) => t.dated >= p.start && t.dated <= p.end).length,
      }))
      .filter((p) => p.count > 0)
      .sort((a, b) => b.count - a.count || b.end.localeCompare(a.end))[0];
    if (best) {
      periodStart = best.start;
      periodEnd = best.end;
    }
  }

  const [draft, priorLoaded] = await Promise.all([
    getYearEndAccountsDraftFromBank(clientId, periodStart, periodEnd),
    loadPriorYearComparatives({
      clientId,
      companyNumber: ch?.companyNumber ?? null,
      periodEnd,
      savedComparatives:
        "accountsComparatives" in client ? client.accountsComparatives : null,
    }),
  ]);

  const showStatements = hasSelectedPeriod || bankTxs.length > 0;

  const apLedger = livePl?.ledger ?? ledger;
  const apPl = livePl?.pl ?? {
    turnoverPence: draft.turnoverPence,
    costOfSalesPence: draft.costOfSalesPence,
    grossProfitPence: draft.grossProfitPence,
    expensesPence: draft.adminExpensesPence,
    depreciationPence: 0,
    financeCostsPence: 0,
    mortgageInterestPaidPence: 0,
    mortgageInterestDuePence: 0,
    profitBeforeTaxPence: draft.profitBeforeTaxPence,
    fixedAssetsNbvPence: 0,
    propertyCostPence: 0,
    loansClosingPence: 0,
    mortgagesClosingPence: 0,
    lineCount: draft.lineCount,
    uncategorisedCount: draft.uncategorisedCount,
  };
  const comparatives = priorLoaded.comparatives;
  const showPriorYear = !poa.firstYear;
  const prior =
    showPriorYear && comparativesHaveFigures(comparatives)
      ? priorFiguresForStatements(comparatives)
      : null;

  return (
    <div>
      <div className="space-y-6">
        <CtAccountsProduction
          clientId={clientId}
          clientSlug={slug}
          clientEmail={client.contactEmail ?? null}
          periodStart={periodStart}
          periodEnd={periodEnd}
          selectedStart={showStatements ? periodStart : null}
          selectedEnd={showStatements ? periodEnd : null}
          periods={[
            ...ctPeriods.map((p) => ({ start: p.start, end: p.end })),
            ...ctReturns.map((r) => ({ start: r.periodStart, end: r.periodEnd })),
          ]}
          priorReturnPeriodEnds={ctReturns
            .filter(
              (r) =>
                r.status === "submitted" ||
                (r.figures &&
                  typeof r.figures === "object" &&
                  comparativesHaveFigures(
                    comparativesFromCt600Figures(
                      r.figures as Record<string, unknown>,
                    ),
                  )),
            )
            .map((r) => r.periodEnd)}
          transactions={bankTxs.map((t) => ({
            id: String(t.id),
            dated: String(t.dated),
            description: String(t.description),
            amountPence: Number(t.amountPence),
            category: String(t.category),
          }))}
          ledger={apLedger}
          pl={apPl}
        />

        {showStatements ? (
          <>
            <div className="panel p-5">
              <div>
                <h2 className="display text-2xl text-ink">Draft figures</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  From {draft.lineCount} bank lines
                  {draft.uncategorisedCount
                    ? ` · ${draft.uncategorisedCount} still need review`
                    : ""}
                  . Reallocate categories on the{" "}
                  <Link
                    href={`/clients/${slug}/bank`}
                    className="text-sea underline"
                  >
                    Bank
                  </Link>{" "}
                  page, then refresh.
                </p>
              </div>

          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-line bg-sand/40 p-3">
              <dt className="text-xs font-bold uppercase text-ink-soft">
                Turnover
              </dt>
              <dd className="figures mt-1 text-lg">{gbp(draft.turnoverPence)}</dd>
            </div>
            <div className="rounded-lg border border-line bg-sand/40 p-3">
              <dt className="text-xs font-bold uppercase text-ink-soft">
                Admin expenses
              </dt>
              <dd className="figures mt-1 text-lg">
                {gbp(draft.adminExpensesPence)}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-sand/40 p-3">
              <dt className="text-xs font-bold uppercase text-ink-soft">
                Profit before tax
              </dt>
              <dd className="figures mt-1 text-lg">
                {gbp(draft.profitBeforeTaxPence)}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-sand/40 p-3">
              <dt className="text-xs font-bold uppercase text-ink-soft">
                Cash at bank
              </dt>
              <dd className="figures mt-1 text-lg">
                {formatStatementAmount(draft.balanceSheet.cashAtBankPence, gbp)}
              </dd>
            </div>
          </dl>

          {ch?.companyNumber && (
            <p className="mt-4 text-xs text-ink-soft">
              Pack will use Companies House data for {ch.companyNumber}
              {ch.registeredOffice ? ` · ${ch.registeredOffice}` : ""}.
            </p>
          )}
        </div>

            <AccountsPackStatements
              clientId={clientId}
              draft={draft}
              companyName={client.name}
              showPriorYear={showPriorYear}
              prior={prior}
              initialComparatives={comparatives}
              ledger={apLedger}
            />

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <AccountsPackEmailButton
                clientId={clientId}
                contactEmail={client.contactEmail}
                companyName={client.name}
                periodStart={periodStart}
                periodEnd={periodEnd}
              />
              <a
                href={`/clients/${slug}/accounts-pack/print?start=${periodStart}&end=${periodEnd}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary"
              >
                Open printable pack
              </a>
            </div>
          </>
        ) : null}

        <ClientDeskWorklogs clientId={clientId} desk="accounts" />
      </div>
    </div>
  );
}
