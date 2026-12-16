import { z } from "zod";
import { TAX_YEAR_LABEL } from "@/lib/sa100/rates-2025-26";

const money = z.coerce.number().min(0).default(0);

export const sa800PartnerSchema = z.object({
  id: z.string().min(1),
  name: z.string().default(""),
  nino: z.string().default(""),
  /** Profit share percentage (must sum ~100 across partners) */
  sharePct: z.coerce.number().min(0).max(100).default(0),
});

/**
 * SA800 Partnership Tax Return draft — box numbers match HMRC stationery
 * (trading pages 3.x and partnership statement).
 */
export const sa800DraftSchema = z.object({
  taxYear: z.string().default(TAX_YEAR_LABEL),
  partnershipName: z.string().default(""),
  partnershipUtr: z.string().default(""),
  tradeDescription: z.string().default(""),
  /** Accounting period start / end (boxes 3.4 / 3.5) */
  booksFrom: z.string().default(""),
  booksTo: z.string().default(""),
  /** Date partnership started (box 3.7) */
  startedDate: z.string().default(""),
  /** Date partnership ceased (box 3.8) */
  ceasedDate: z.string().default(""),
  /** Traditional accruals accounting (box 3.9). Unticked = cash basis. */
  traditionalAccounting: z.boolean().default(false),
  /** Box 3.10 — no trading income pages needed */
  noTradingIncome: z.boolean().default(false),
  /** Box 3.11 — accounts do not cover full period */
  accountsDoNotCoverPeriod: z.boolean().default(false),

  // Page 2 questions
  q1UkProperty: z.boolean().default(false),
  q2Foreign: z.boolean().default(false),
  q3Trade: z.boolean().default(true),
  q4ChargeableAssets: z.boolean().default(false),
  q5SpecialPartners: z.boolean().default(false),
  q6Ukeig: z.boolean().default(false),
  exportGoods: z.boolean().default(false),
  exportServices: z.boolean().default(false),
  exportNeither: z.boolean().default(true),

  // Capital allowances summary (page 3)
  box313A: money, // AIA
  box314: money, // zero-emission goods vehicle
  box314A: money, // balancing charge AIA / related
  box315A: money,
  box316: money, // 18% WDAs
  box316A: money,
  box317: money, // balancing charges (paired)
  box318: money, // 6% WDAs
  box318A: money, // zero-emission car
  box318B: money, // electric charge-point
  box320: money, // SBA
  box321: money, // Freeports / enhanced
  /** Balancing charges entered against CA lines (feed box 3.23) */
  box317Bc: money,
  box314ABc: money,
  box316ABc: money,
  box321Bc: money,

  // Simplified income/expenses under £90k (boxes 3.24–3.26)
  useSimplified: z.boolean().default(true),
  box324: money,
  box325: money,

  // Detailed P&L (£90k–£15m) — boxes 3.29–3.73
  vatFiguresIncludeVat: z.boolean().nullable().default(null),
  box329: money, // turnover
  box350: money, // other income / profits

  // Disallowable (3.30–3.45) paired with total expenses (3.46–3.63)
  box330: money,
  box346: money, // cost of sales
  box331: money,
  box347: money, // CIS subcontractors
  box332: money,
  box348: money, // other direct costs
  box333: money,
  box351: money, // employee costs
  box334: money,
  box352: money, // premises
  box335: money,
  box353: money, // repairs
  box336: money,
  box354: money, // admin
  box337: money,
  box355: money, // motor
  box338: money,
  box356: money, // travel
  box339: money,
  box357: money, // advertising
  box340: money,
  box358: money, // legal / professional
  box341: money,
  box359: money, // bad debts
  box342: money,
  box360: money, // interest
  box343: money,
  box361: money, // other finance
  box344: money,
  box362: money, // depreciation
  box345: money,
  box363: money, // other expenses

  box367: money, // goods for personal use / other adjustments
  box371: money, // other deductions from net profit

  partners: z.array(sa800PartnerSchema).max(100).default([]),
  declarationName: z.string().default(""),
  declarationCapacity: z.string().default("Partner"),
  declarationDate: z.string().default(""),
  additionalInfo: z.string().default(""),
});

export type Sa800Draft = z.infer<typeof sa800DraftSchema>;
export type Sa800Partner = z.infer<typeof sa800PartnerSchema>;

function newPartner(sharePct: number): Sa800Partner {
  return {
    id: crypto.randomUUID(),
    name: "",
    nino: "",
    sharePct,
  };
}

/** Map legacy short-form drafts into box-numbered fields. */
function migrateLegacy(raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };
  const map: Array<[string, string]> = [
    ["turnover", "box329"],
    ["otherIncome", "box350"],
    ["costOfGoods", "box346"],
    ["staffCosts", "box351"],
    ["premisesCosts", "box352"],
    ["otherExpenses", "box363"],
  ];
  for (const [oldKey, newKey] of map) {
    if (out[newKey] == null && out[oldKey] != null) {
      out[newKey] = out[oldKey];
    }
  }
  return out;
}

export function emptySa800Draft(
  partial?: Partial<Sa800Draft> & Record<string, unknown>,
): Sa800Draft {
  const migrated = migrateLegacy({
    taxYear: TAX_YEAR_LABEL,
    partners: [newPartner(50), newPartner(50)],
    ...partial,
  });
  return sa800DraftSchema.parse(migrated);
}

export function parseSa800Draft(raw: unknown): Sa800Draft {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return sa800DraftSchema.parse(migrateLegacy(obj));
}

/** Expense lines on the detailed SA800 trading page (total + disallowable). */
export const SA800_EXPENSE_LINES = [
  {
    totalBox: "3.46",
    disBox: "3.30",
    totalKey: "box346" as const,
    disKey: "box330" as const,
    label: "Cost of sales",
  },
  {
    totalBox: "3.47",
    disBox: "3.31",
    totalKey: "box347" as const,
    disKey: "box331" as const,
    label: "Construction industry subcontractor costs",
  },
  {
    totalBox: "3.48",
    disBox: "3.32",
    totalKey: "box348" as const,
    disKey: "box332" as const,
    label: "Other direct costs",
  },
  {
    totalBox: "3.51",
    disBox: "3.33",
    totalKey: "box351" as const,
    disKey: "box333" as const,
    label: "Employee costs",
  },
  {
    totalBox: "3.52",
    disBox: "3.34",
    totalKey: "box352" as const,
    disKey: "box334" as const,
    label: "Premises costs",
  },
  {
    totalBox: "3.53",
    disBox: "3.35",
    totalKey: "box353" as const,
    disKey: "box335" as const,
    label: "Repairs",
  },
  {
    totalBox: "3.54",
    disBox: "3.36",
    totalKey: "box354" as const,
    disKey: "box336" as const,
    label: "General administrative expenses",
  },
  {
    totalBox: "3.55",
    disBox: "3.37",
    totalKey: "box355" as const,
    disKey: "box337" as const,
    label: "Motor expenses",
  },
  {
    totalBox: "3.56",
    disBox: "3.38",
    totalKey: "box356" as const,
    disKey: "box338" as const,
    label: "Travel and subsistence",
  },
  {
    totalBox: "3.57",
    disBox: "3.39",
    totalKey: "box357" as const,
    disKey: "box339" as const,
    label: "Advertising, promotion and entertainment",
  },
  {
    totalBox: "3.58",
    disBox: "3.40",
    totalKey: "box358" as const,
    disKey: "box340" as const,
    label: "Legal and professional costs",
  },
  {
    totalBox: "3.59",
    disBox: "3.41",
    totalKey: "box359" as const,
    disKey: "box341" as const,
    label: "Bad debts",
  },
  {
    totalBox: "3.60",
    disBox: "3.42",
    totalKey: "box360" as const,
    disKey: "box342" as const,
    label: "Interest and alternative finance payments",
  },
  {
    totalBox: "3.61",
    disBox: "3.43",
    totalKey: "box361" as const,
    disKey: "box343" as const,
    label: "Other finance charges",
  },
  {
    totalBox: "3.62",
    disBox: "3.44",
    totalKey: "box362" as const,
    disKey: "box344" as const,
    label: "Depreciation and loss/(profit) on sale",
  },
  {
    totalBox: "3.63",
    disBox: "3.45",
    totalKey: "box363" as const,
    disKey: "box345" as const,
    label: "Other expenses including partnership charges",
  },
] as const;

export type Sa800ExpenseTotalKey = (typeof SA800_EXPENSE_LINES)[number]["totalKey"];
export type Sa800ExpenseDisKey = (typeof SA800_EXPENSE_LINES)[number]["disKey"];
