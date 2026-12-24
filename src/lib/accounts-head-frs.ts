/**
 * Which FRS 105 / FRS 102 1A face line a bank accounts head rolls into on the
 * year-end draft. Mirrors `summariseForYearEndAccounts` so the desk can show
 * where each allocated head lands before the pack is produced.
 */
import {
  CATEGORY_LABELS,
  NOTE8_LABELS,
  isCustomCategoryId,
  isProvisionalReviewLabel,
  resolveNote8Key,
  rollsToTradeDebtors,
} from "@/lib/bank-categories";

export type FrsFaceGroup =
  | "turnover"
  | "cost_of_sales"
  | "admin_expenses"
  | "finance"
  | "tax"
  | "dividends"
  | "debtors"
  | "excluded"
  | "review";

export const FRS_FACE_GROUP_LABEL: Record<FrsFaceGroup, string> = {
  turnover: "Turnover",
  cost_of_sales: "Cost of sales",
  admin_expenses: "Administrative expenses",
  finance: "Finance costs",
  tax: "Tax (creditor within one year)",
  dividends: "Dividends (reserves)",
  debtors: "Debtors / creditors (Note 2)",
  excluded: "Not in P&L (drawings / transfers)",
  review: "Needs allocation",
};

export function frsFaceGroupForCategory(category: string): FrsFaceGroup {
  if (category === "turnover" || category === "other_income") return "turnover";
  if (category === "cost_of_sales") return "cost_of_sales";
  if (
    category === "tax" ||
    category === "vat_payment" ||
    category === "paye_payment" ||
    category === "ct_payment"
  ) {
    return "tax";
  }
  if (category === "dividends") return "dividends";
  if (category === "drawings" || category === "transfer") return "excluded";
  if (category === "uncategorised") return "review";
  if (
    rollsToTradeDebtors(category) ||
    category === "other_debtors" ||
    category === "trade_creditors" ||
    category === "loan_repayment" ||
    category === "other_creditors"
  ) {
    return "debtors";
  }
  if (isCustomCategoryId(category)) return "admin_expenses";
  const note8 = resolveNote8Key(category as Parameters<typeof resolveNote8Key>[0]);
  if (note8 === "finance") return "finance";
  if (note8) return "admin_expenses";
  return "review";
}

/** Heads that still need a deliberate allocation (not yet mapped to a real accounts head). */
export function headNeedsAllocation(
  category: string,
  label: string,
): boolean {
  if (category === "uncategorised" || category === "expense_queries") return true;
  return isCustomCategoryId(category) && isProvisionalReviewLabel(label);
}

/** Short label for a built-in accounts head (Note 8 wording where it exists). */
export function builtInHeadLabel(category: string): string {
  const note8 = resolveNote8Key(category as Parameters<typeof resolveNote8Key>[0]);
  if (note8) return NOTE8_LABELS[note8];
  return CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS] ?? category;
}
