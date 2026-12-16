import {
  SA800_EXPENSE_LINES,
  type Sa800Draft,
} from "@/lib/sa800/schema";

export type Sa800PartnerShare = {
  id: string;
  name: string;
  nino: string;
  sharePct: number;
  profitShare: number;
};

export type Sa800Calculation = {
  /** Box 3.22 — total capital allowances */
  box322: number;
  /** Box 3.23 — total balancing charges */
  box323: number;
  /** Effective turnover for the £90k threshold */
  turnover: number;
  useSimplified: boolean;
  /** Boxes 3.24–3.26 (simplified path) */
  box324: number;
  box325: number;
  box326: number;
  /** Detailed path */
  box349: number; // gross profit
  box364: number; // total expenses 3.51–3.63
  box365: number; // net profit/(loss)
  box366: number; // disallowable total 3.30–3.45
  box368: number; // balancing charges (= 3.23)
  box369: number; // additions
  box370: number; // capital allowances (= 3.22)
  box372: number; // deductions
  box373: number; // net business profit for tax
  /** Box 3.83 profit or 3.84 loss */
  box383: number;
  box384: number;
  totalIncome: number;
  totalExpenses: number;
  profitBeforeAllocation: number;
  partnerShares: Sa800PartnerShare[];
  sharePctTotal: number;
  sharePctBalanced: boolean;
};

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateSa800(draft: Sa800Draft): Sa800Calculation {
  const box322 = round2(
    draft.box313A +
      draft.box314 +
      draft.box315A +
      draft.box316 +
      draft.box318 +
      draft.box318A +
      draft.box318B +
      draft.box320 +
      draft.box321,
  );
  const box323 = round2(
    draft.box314A +
      draft.box316A +
      draft.box317 +
      draft.box317Bc +
      draft.box314ABc +
      draft.box316ABc +
      draft.box321Bc,
  );

  const expenseTotal = SA800_EXPENSE_LINES.reduce(
    (s, line) => s + draft[line.totalKey],
    0,
  );
  const disallowableTotal = SA800_EXPENSE_LINES.reduce(
    (s, line) => s + draft[line.disKey],
    0,
  );

  const turnover = draft.box329 > 0 ? draft.box329 : draft.box324;
  const useSimplified = draft.useSimplified;

  let box324 = draft.box324;
  let box325 = draft.box325;
  if (useSimplified) {
    if (!box324) box324 = turnover || draft.box329;
    if (!box325 && expenseTotal > 0) {
      box325 = round2(expenseTotal - disallowableTotal + box322);
    }
  }
  const box326 = round2(box324 - box325);

  const directCosts = draft.box346 + draft.box347 + draft.box348;
  const box349 = round2(draft.box329 - directCosts);
  // Total expenses boxes 3.51 to 3.63
  const box364 = round2(
    draft.box351 +
      draft.box352 +
      draft.box353 +
      draft.box354 +
      draft.box355 +
      draft.box356 +
      draft.box357 +
      draft.box358 +
      draft.box359 +
      draft.box360 +
      draft.box361 +
      draft.box362 +
      draft.box363,
  );
  // 3.65 = 3.49 + 3.50 − 3.64
  const box365 = round2(box349 + draft.box350 - box364);
  const box366 = round2(disallowableTotal);
  const box368 = box323;
  const box369 = round2(box366 + draft.box367 + box368);
  const box370 = box322;
  const box372 = round2(box370 + draft.box371);
  const box373 = round2(box365 + box369 - box372);

  const profitForTax = useSimplified ? box326 : box373;
  const box383 = profitForTax >= 0 ? profitForTax : 0;
  const box384 = profitForTax < 0 ? Math.abs(profitForTax) : 0;

  const totalIncome = useSimplified
    ? box324
    : round2(draft.box329 + draft.box350);
  const totalExpenses = useSimplified ? box325 : round2(expenseTotal);
  const profitBeforeAllocation = Math.max(0, profitForTax);

  const sharePctTotal = draft.partners.reduce((s, p) => s + p.sharePct, 0);
  const partnerShares = draft.partners.map((p) => ({
    id: p.id,
    name: p.name.trim() || "Partner",
    nino: p.nino.trim(),
    sharePct: p.sharePct,
    profitShare:
      sharePctTotal > 0
        ? round2((profitBeforeAllocation * p.sharePct) / sharePctTotal)
        : 0,
  }));

  return {
    box322,
    box323,
    turnover: turnover || draft.box329 || box324,
    useSimplified,
    box324,
    box325,
    box326,
    box349,
    box364,
    box365,
    box366,
    box368,
    box369,
    box370,
    box372,
    box373,
    box383,
    box384,
    totalIncome,
    totalExpenses,
    profitBeforeAllocation,
    partnerShares,
    sharePctTotal,
    sharePctBalanced: Math.abs(sharePctTotal - 100) < 0.05,
  };
}
