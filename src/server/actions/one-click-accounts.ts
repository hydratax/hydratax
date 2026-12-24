"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/server/auth/session";
import { getClient } from "@/server/actions/clients";
import {
  listBankTransactions,
  updateBankCategoriesBulk,
} from "@/server/actions/bank";
import { getBankLedger } from "@/server/actions/bank-ledger";
import { listCustomBankCategories } from "@/server/actions/custom-categories";
import { matchMerchantIdentifier } from "@/server/bank/merchant-identifiers";
import { matchMerchant } from "@/server/bank/merchants";
import { matchOccupationHint } from "@/lib/occupation-hints";
import {
  customCategoryId,
  isCustomCategoryId,
  isProvisionalReviewLabel,
  resolveNote8Key,
  type BankCategory,
} from "@/lib/bank-categories";

export type OneClickAccountsSummary = {
  ok: true;
  totalLines: number;
  autoAllocated: number;
  breakdown: {
    vat: number;
    paye: number;
    ct: number;
    loans: number;
    expenses: number;
    turnover: number;
    needsReview: number;
  };
};

/**
 * One-Click Accounts Preparation:
 * Smartly inspects every unallocated / review / generic-tax transaction in the accounting period,
 * routes HMRC VAT / PAYE / CT, Loans / HP, Salaries, Dividends, Turnover & Note 8 expenses
 * into their proper heads (respecting the accountant's own rules first), and keeps any
 * remaining unclear outflows in `expense_queries` (Other debtors) so 100% of bank transactions
 * are accounted for and the Balance Sheet stays in double-entry balance.
 * The accountant can freely adjust any head afterwards.
 */
export async function prepareAccountsOneClick(input: {
  clientId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<OneClickAccountsSummary> {
  const session = await requireSession();
  if (session.role === "readonly") throw new Error("Forbidden");

  const client = await getClient(input.clientId);
  const [txs, ledger, customRows] = await Promise.all([
    listBankTransactions(client.id),
    getBankLedger(client.id),
    listCustomBankCategories().catch(() => []),
  ]);

  const provisionalCustomIds = new Set(
    customRows
      .filter((c) => isProvisionalReviewLabel(c.label))
      .map((c) => customCategoryId(c.id)),
  );

  // Build lender matchers from the client's active Loan accounts
  const loanMatchers = ledger.loans
    .map((loan) => ({
      tokens: loan.name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(
          (w: string) =>
            w.length >= 3 &&
            !["ltd", "limited", "bank", "loan", "plc"].includes(w),
        ),
      category: loan.repaymentCategory || "loan_repayment",
    }))
    .filter((m) => m.tokens.length > 0);

  const inPeriod = txs.filter(
    (t) => t.dated >= input.periodStart && t.dated <= input.periodEnd,
  );

  const occupation =
    "industry" in client && typeof client.industry === "string"
      ? client.industry
      : null;

  const updatesByCategory = new Map<string, string[]>();
  const breakdown = {
    vat: 0,
    paye: 0,
    ct: 0,
    loans: 0,
    expenses: 0,
    turnover: 0,
    needsReview: 0,
  };

  for (const tx of inPeriod) {
    const curCat = String(tx.category);
    const shouldClassify =
      curCat === "uncategorised" ||
      curCat === "expense_queries" ||
      curCat === "tax" ||
      provisionalCustomIds.has(curCat) ||
      (isCustomCategoryId(curCat) && !customRows.some((c) => customCategoryId(c.id) === curCat));

    if (!shouldClassify) continue;

    const desc = String(tx.description ?? "");
    const descLower = desc.toLowerCase();
    const amountPence = Number(tx.amountPence);

    let target: string | null = null;

    // 1) Accountant's own practice rules (strictly scoped to session.practiceId)
    const practiceRule = await matchMerchantIdentifier(desc, session.practiceId).catch(
      () => null,
    );
    if (practiceRule && !provisionalCustomIds.has(practiceRule.category)) {
      target = practiceRule.category;
    }

    // 2) Match against the client's Loan accounts (lender name)
    if (!target && loanMatchers.length > 0) {
      const hit = loanMatchers.find((m) =>
        m.tokens.some((tok) => descLower.includes(tok)),
      );
      if (hit) target = hit.category;
    }

    // 3) Smart UK merchant / HMRC / Loan / Salary / Dividend classifier
    if (!target) {
      const byTrade = matchOccupationHint(desc, occupation);
      if (byTrade) {
        target = byTrade.category;
      } else {
        const merchant = matchMerchant(desc);
        if (merchant) {
          target = merchant.category;
        }
      }
    }

    // 4) Fallback: positive inflows -> Turnover; uncertain outflows -> Expense queries (Debtors)
    if (!target) {
      target = amountPence > 0 ? "turnover" : "expense_queries";
    }

    // Refine generic "tax" fallback if HMRC description wasn't specific
    if (target === "tax") {
      if (/\bvat\b/i.test(desc)) target = "vat_payment";
      else if (/\bpaye|nic|cumbernauld|shipley\b/i.test(desc)) target = "paye_payment";
      else if (/\bcorp|ct|cotax\b/i.test(desc)) target = "ct_payment";
    }

    if (target === "expense_queries") {
      breakdown.needsReview += 1;
    } else if (target === "vat_payment") {
      breakdown.vat += 1;
    } else if (target === "paye_payment") {
      breakdown.paye += 1;
    } else if (target === "ct_payment") {
      breakdown.ct += 1;
    } else if (target === "loan_repayment") {
      breakdown.loans += 1;
    } else if (target === "turnover" || target === "other_income") {
      breakdown.turnover += 1;
    } else if (
      target === "cost_of_sales" ||
      resolveNote8Key(target as BankCategory) !== null
    ) {
      breakdown.expenses += 1;
    }

    if (target !== curCat) {
      const bucket = updatesByCategory.get(target) ?? [];
      bucket.push(String(tx.id));
      updatesByCategory.set(target, bucket);
    }
  }

  let autoAllocated = 0;
  for (const [category, ids] of updatesByCategory.entries()) {
    if (ids.length === 0) continue;
    await updateBankCategoriesBulk(ids, category);
    autoAllocated += ids.length;
  }

  revalidatePath(`/clients/${client.id}/accounts-pack`);
  revalidatePath(`/clients/${client.id}/bank`);
  revalidatePath(`/clients/${client.id}/corporation-tax`);

  return {
    ok: true,
    totalLines: inPeriod.length,
    autoAllocated,
    breakdown,
  };
}
