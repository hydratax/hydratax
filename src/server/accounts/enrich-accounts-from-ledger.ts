import {
  buildDebtorCreditorNoteTotals,
  buildNote1Schedule,
  loanInterestForPeriodPence,
  type BankLedger,
  type DoubleEntryAllocation,
} from "@/lib/bank-ledger";
import type {
  TrialBalanceLine,
  YearEndAccountsDraft,
} from "@/server/accounts/year-end-from-bank";
import { computeTaxChargePence } from "@/server/hmrc/ct600/tax-charge";

type BankLine = { category: string; amountPence: number; dated: string };

const NOTE8_HEADS = new Set([
  "directors_remuneration",
  "salaries",
  "rent_rates",
  "admin_office",
  "admin_expenses",
  "travel",
  "fuel",
  "accountancy",
  "legal_professional",
  "consultancy",
  "advertising",
  "insurance",
  "bank_charges",
  "finance",
] as const);

/**
 * Fold bank-ledger assets, debtors, creditors, loans (including multi-head
 * double-entry allocations and active loan interest) into the Digitus-style
 * year-end draft (Notes 1–2 figures, BS totals, trial balance).
 */
export function enrichAccountsDraftFromLedger(
  draft: YearEndAccountsDraft,
  ledger: BankLedger,
  bankLines: BankLine[],
  opts?: { shareCapitalPence?: number },
): YearEndAccountsDraft {
  const note1 = buildNote1Schedule(
    ledger,
    draft.periodStart,
    draft.periodEnd,
  );

  const note8 = { ...draft.note8 };
  let turnoverDelta = 0;
  let costOfSalesDelta = 0;
  let adminDelta = 0;
  let cashDelta = 0;
  let fixedAssetsDelta = 0;
  let otherDebtorsDelta = 0;
  let otherCreditorsDelta = 0;
  let dividendsDelta = 0;
  let shareCapitalDelta = 0;

  // Apply multi-head double-entry allocations.
  // sign = +1 for Debit allocations (counter-entry to Cr Loan / Cr Creditor)
  // sign = -1 for Credit allocations (counter-entry to Dr Debtor)
  const applyAllocations = (
    allocations: DoubleEntryAllocation[] | undefined,
    side: "debit" | "credit",
  ) => {
    if (!allocations || allocations.length === 0) return;
    const isDebit = side === "debit";
    for (const a of allocations) {
      const amt = Math.max(0, Math.round(a.amountPence));
      if (amt === 0) continue;
      if (a.head === "cash_at_bank") {
        cashDelta += isDebit ? amt : -amt;
      } else if (a.head === "turnover") {
        turnoverDelta += isDebit ? -amt : amt;
      } else if (a.head === "cost_of_sales") {
        costOfSalesDelta += isDebit ? amt : -amt;
      } else if (a.head === "fixed_assets") {
        fixedAssetsDelta += isDebit ? amt : -amt;
      } else if (a.head === "other_debtors") {
        otherDebtorsDelta += isDebit ? amt : -amt;
      } else if (a.head === "other_creditors") {
        otherCreditorsDelta += isDebit ? -amt : amt;
      } else if (a.head === "dividends") {
        dividendsDelta += isDebit ? amt : -amt;
      } else if (a.head === "share_capital") {
        shareCapitalDelta += isDebit ? -amt : amt;
      } else if (NOTE8_HEADS.has(a.head as never)) {
        const k = a.head as keyof typeof note8;
        note8[k] = Math.max(0, (note8[k] ?? 0) + (isDebit ? amt : -amt));
        adminDelta += isDebit ? amt : -amt;
      }
    }
  };

  for (const loan of ledger.loans) {
    applyAllocations(loan.doubleEntryAllocations, "debit");
    const loanInterest = loanInterestForPeriodPence(loan);
    if (loanInterest > 0) {
      note8.finance += loanInterest;
      adminDelta += loanInterest;
    }
    const manualRepaid = Math.max(0, loan.paymentsMadePence ?? 0);
    if (manualRepaid > 0) {
      cashDelta -= manualRepaid;
    }
  }
  for (const c of ledger.creditors) {
    if (c.periodEnd && c.periodEnd !== draft.periodEnd) continue;
    applyAllocations(c.doubleEntryAllocations, "debit");
  }
  for (const d of ledger.debtors) {
    if (d.periodEnd && d.periodEnd !== draft.periodEnd) continue;
    applyAllocations(d.doubleEntryAllocations, "credit");
  }

  // Fold ledger depreciation into Note 8 if bank didn't already capture it.
  const extraDep = Math.max(0, note1.total.depChargePence - note8.depreciation);
  if (extraDep > 0) {
    note8.depreciation += extraDep;
  }

  const turnoverPence = draft.turnoverPence + turnoverDelta;
  const costOfSalesPence = draft.costOfSalesPence + costOfSalesDelta;
  const grossProfitPence = turnoverPence - costOfSalesPence;
  const adminExpensesPence = draft.adminExpensesPence + extraDep + adminDelta;
  const profitBeforeTaxPence = grossProfitPence - adminExpensesPence;
  const taxationPence = computeTaxChargePence(profitBeforeTaxPence);
  const profitAfterTaxPence = profitBeforeTaxPence - taxationPence;
  const dividendsPence = draft.dividendsPence + dividendsDelta;

  const note2 = buildDebtorCreditorNoteTotals(
    ledger,
    bankLines,
    draft.periodStart,
    draft.periodEnd,
    { corporationTaxPence: taxationPence },
  );

  const fixedFromLedger = note1.total.nbvCarriedForwardPence;
  const baseFixedAssets =
    fixedFromLedger > 0
      ? fixedFromLedger
      : draft.balanceSheet.fixedAssetsPence;
  const fixedAssetsPence =
    baseFixedAssets === null
      ? fixedAssetsDelta !== 0
        ? fixedAssetsDelta
        : null
      : baseFixedAssets + fixedAssetsDelta;

  // Prefer ledger debtors; fall back to bank-query debtors already on draft.
  const baseDebtors =
    note2.debtorsTotalPence > 0
      ? note2.debtorsTotalPence
      : draft.balanceSheet.otherDebtorsPence;
  const otherDebtorsPence = baseDebtors + otherDebtorsDelta;

  const unpaidCt = Math.max(
    0,
    taxationPence - (draft.settlements?.ctPaidPence ?? 0),
  );
  const baseCreditorsWithin =
    note2.creditorsWithinTotalPence > 0
      ? note2.creditorsWithinTotalPence
      : unpaidCt;
  const creditorsWithinOneYearPence = Math.max(
    0,
    baseCreditorsWithin + otherCreditorsDelta,
  );

  const creditorsAfterOneYearPence =
    note2.creditorsAfterOneYearPence > 0
      ? note2.creditorsAfterOneYearPence
      : draft.balanceSheet.creditorsAfterOneYearPence;

  const retainedCarriedForwardPence =
    draft.retainedBroughtForwardPence === null
      ? draft.retainedCarriedForwardPence
      : draft.retainedBroughtForwardPence +
        profitAfterTaxPence -
        dividendsPence;

  const cashAtBankPence =
    draft.balanceSheet.cashAtBankPence === null
      ? cashDelta !== 0
        ? cashDelta
        : null
      : draft.balanceSheet.cashAtBankPence + cashDelta;

  const netCurrentAssetsPence =
    cashAtBankPence === null
      ? draft.balanceSheet.netCurrentAssetsPence
      : otherDebtorsPence + cashAtBankPence - creditorsWithinOneYearPence;

  const totalNetAssetsPence =
    fixedAssetsPence === null || netCurrentAssetsPence === null
      ? draft.balanceSheet.totalNetAssetsPence
      : fixedAssetsPence +
        netCurrentAssetsPence -
        (creditorsAfterOneYearPence ?? 0);

  const baseShareCapital =
    opts?.shareCapitalPence ?? draft.balanceSheet.shareCapitalPence;
  const shareCapitalPence =
    baseShareCapital === null
      ? shareCapitalDelta !== 0
        ? shareCapitalDelta
        : null
      : baseShareCapital + shareCapitalDelta;

  const enriched: YearEndAccountsDraft = {
    ...draft,
    turnoverPence,
    costOfSalesPence,
    grossProfitPence,
    adminExpensesPence,
    profitBeforeTaxPence,
    taxationPence,
    profitAfterTaxPence,
    dividendsPence,
    retainedCarriedForwardPence,
    note8,
    note1,
    note2,
    balanceSheet: {
      ...draft.balanceSheet,
      fixedAssetsPence,
      otherDebtorsPence,
      cashAtBankPence,
      creditorsWithinOneYearPence,
      creditorsAfterOneYearPence,
      shareCapitalPence,
      profitAndLossReservePence: retainedCarriedForwardPence,
      netCurrentAssetsPence,
      totalNetAssetsPence,
    },
  };

  enriched.trialBalance = buildTrialBalance(enriched);
  return enriched;
}

function line(
  code: string,
  name: string,
  debitPence: number,
  creditPence: number,
): TrialBalanceLine {
  return {
    code,
    name,
    debitPence: Math.max(0, Math.round(debitPence)),
    creditPence: Math.max(0, Math.round(creditPence)),
  };
}

/** Digitus-style TB rolled from the enriched draft. */
export function buildTrialBalance(
  draft: YearEndAccountsDraft,
): TrialBalanceLine[] {
  const n8 = draft.note8;
  const n1 = draft.note1;
  const n2 = draft.note2;
  const bs = draft.balanceSheet;
  const rows: TrialBalanceLine[] = [
    line("1000", "Sales", 0, draft.turnoverPence),
    line("1210", "Domestic purchases", draft.costOfSalesPence, 0),
    line("1420", "Directors Salaries", n8.directors_remuneration, 0),
    line("1400", "Wages & Salaries", n8.salaries, 0),
    line("1431", "Accountancy Fees", n8.accountancy, 0),
    line("1432", "Legal and Professional Fees", n8.legal_professional, 0),
    line("14340", "Management & Consultancy fees", n8.consultancy, 0),
    line("1441", "Rent", n8.rent_rates, 0),
    line("1571", "Advertising", n8.advertising, 0),
    line("1517", "Bank Charges", n8.bank_charges, 0),
    line("1573", "General Insurance", n8.insurance, 0),
    line("1463", "General Travel Expenses", n8.travel, 0),
    line("1460", "Petrol and Oil", n8.fuel, 0),
    line("1577", "Telephone, Fax & Internet", n8.admin_office, 0),
    line("2500", "Interest on Loan", n8.finance, 0),
    line(
      "1576",
      "Stationery & Postage / Admin",
      n8.admin_expenses,
      0,
    ),
    line(
      "1544",
      "Depreciation Charge: Fixtures & Fittings",
      n8.depreciation,
      0,
    ),
    line(
      "4100",
      "Fixtures & Fittings - Cost",
      n1?.fixtures.costCarriedForwardPence ?? 0,
      0,
    ),
    line(
      "4080",
      "Motor Vehicles - Cost",
      n1?.motor.costCarriedForwardPence ?? 0,
      0,
    ),
    line(
      "4060",
      "Plant & Machinery - Cost",
      n1?.plant.costCarriedForwardPence ?? 0,
      0,
    ),
    line(
      "4040",
      "Freehold Premises - Cost",
      n1?.freehold.costCarriedForwardPence ?? 0,
      0,
    ),
    line(
      "4700",
      "Trade Debtors",
      n2?.debtors.trade ?? bs.otherDebtorsPence,
      0,
    ),
    line(
      "4720",
      "Called Up Share Capital Not Paid",
      n2?.debtors.unpaid_share_capital ?? 0,
      0,
    ),
    line("5220", "Cash at bank", bs.cashAtBankPence ?? 0, 0),
    line("8003", "Dividend Paid", draft.dividendsPence, 0),
    line(
      "5450",
      "Other Creditors",
      0,
      (n2?.creditorsWithin.other ?? 0) +
        (n2?.creditorsWithin.accountancy ?? 0) +
        (n2?.creditorsWithin.accruals ?? 0) +
        (n2?.creditorsWithin.trade ?? 0),
    ),
    line(
      "5430",
      "Corporation Tax",
      0,
      n2?.creditorsWithin.corporation_tax ?? draft.taxationPence,
    ),
    line("5432", "VAT", 0, n2?.creditorsWithin.vat ?? 0),
    line("5431", "PAYE & Social Security", 0, n2?.creditorsWithin.paye ?? 0),
    line(
      "7010",
      "Equity Share Capital b/fwd",
      0,
      bs.shareCapitalPence ?? 0,
    ),
    line(
      "8000",
      "Profit & Loss Account b/fwd",
      draft.retainedBroughtForwardPence != null &&
        draft.retainedBroughtForwardPence < 0
        ? -draft.retainedBroughtForwardPence
        : 0,
      draft.retainedBroughtForwardPence != null &&
        draft.retainedBroughtForwardPence > 0
        ? draft.retainedBroughtForwardPence
        : 0,
    ),
    line(
      "5510",
      "Bank Loans & Overdrafts (secured)",
      0,
      bs.creditorsAfterOneYearPence ?? 0,
    ),
  ];

  // Balancing figure: current-year profit after tax on credit (or debit if loss).
  const debitSum = rows.reduce((s, r) => s + r.debitPence, 0);
  const creditSum = rows.reduce((s, r) => s + r.creditPence, 0);
  const gap = debitSum - creditSum;
  if (gap > 0) {
    rows.push(line("9999", "Suspense / balancing (credit)", 0, gap));
  } else if (gap < 0) {
    rows.push(line("9999", "Suspense / balancing (debit)", -gap, 0));
  }

  return rows.filter((r) => r.debitPence !== 0 || r.creditPence !== 0);
}
