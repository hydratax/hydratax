import {
  EMPTY_COMPARATIVES,
  type PriorNote1Breakdown,
  type PriorYearComparatives,
} from "@/lib/accounting-periods";

function parseAmountToken(token: string): number | null {
  const t = token.trim();
  if (!t) return null;
  if (/^[-–—]$/.test(t)) return 0;
  const isParen = t.startsWith("(") && t.endsWith(")");
  const cleaned = t.replace(/[£,\s()]/g, "");
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  const signed = isParen ? -Math.abs(n) : n;
  return Math.round(signed * 100);
}

function extractColumnTokens(tail: string): string[] {
  const tokens: string[] = [];
  const re =
    /(\(?-?£?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?\)?|\(?-?£?\d+(?:\.\d{1,2})?\)?|(?<=\s|^)[-–—](?=\s|$))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tail)) !== null) {
    if (m[1]) tokens.push(m[1].trim());
  }
  return tokens;
}

function extractAmountFromLines(
  lines: string[],
  patterns: RegExp[],
  opts?: { expectedNote?: number; allowZeroDash?: boolean; hasNoteColumn?: boolean },
): number | null {
  const expectedNote = opts?.expectedNote;
  const allowZeroDash = opts?.allowZeroDash ?? true;
  const hasNoteColumn = opts?.hasNoteColumn ?? expectedNote != null;

  for (const re of patterns) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      if (!re.test(line)) continue;

      const afterLabel = line.replace(re, "").trim();
      let tokens = extractColumnTokens(afterLabel);

      if (
        tokens.length === 0 ||
        (tokens.length === 1 &&
          expectedNote != null &&
          tokens[0] === String(expectedNote))
      ) {
        for (let look = 1; look <= 3 && i + look < lines.length; look++) {
          const nextLine = lines[i + look]?.trim() ?? "";
          if (!nextLine) continue;
          const nextTokens = extractColumnTokens(nextLine);
          if (
            nextTokens.length > 0 &&
            nextLine.replace(/[\d£,().\s\-–—]/g, "").length === 0
          ) {
            tokens = [...tokens, ...nextTokens];
            if (tokens.length >= (expectedNote != null ? 2 : 1)) break;
          } else {
            break;
          }
        }
      }

      if (tokens.length === 0) continue;

      if (expectedNote != null && tokens[0] === String(expectedNote)) {
        tokens = tokens.slice(1);
      } else if (
        hasNoteColumn &&
        tokens.length >= 2 &&
        /^\d{1,2}$/.test(tokens[0]!) &&
        Number(tokens[0]!) >= 1 &&
        Number(tokens[0]!) <= 15 &&
        !tokens[0]!.includes("£") &&
        !tokens[0]!.includes(",")
      ) {
        tokens = tokens.slice(1);
      }

      if (tokens.length === 0) continue;
      const first = tokens[0]!;
      if (/^[-–—]$/.test(first)) {
        return allowZeroDash ? 0 : null;
      }
      const pence = parseAmountToken(first);
      if (pence !== null) return pence;
    }
  }
  return null;
}

function splitCleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function sliceBetween(
  lines: string[],
  startRe: RegExp,
  endRe?: RegExp,
): string[] {
  const startIdx = lines.findIndex((l) => startRe.test(l));
  if (startIdx < 0) return [];
  const rest = lines.slice(startIdx + 1);
  if (!endRe) return rest;
  const endIdx = rest.findIndex((l) => endRe.test(l));
  return endIdx < 0 ? rest : rest.slice(0, endIdx);
}

function parseNote1FromLines(note1Lines: string[]): PriorNote1Breakdown | null {
  if (note1Lines.length === 0) return null;

  const headerText = note1Lines.slice(0, 8).join(" ").toLowerCase();
  const colPositions: Array<{
    key: "fixtures" | "motor" | "plant" | "freehold";
    idx: number;
  }> = [];
  const fIdx = headerText.search(/fixtures|fittings|equipment/);
  if (fIdx >= 0) colPositions.push({ key: "fixtures", idx: fIdx });
  const mIdx = headerText.search(/motor|vehicle/);
  if (mIdx >= 0) colPositions.push({ key: "motor", idx: mIdx });
  const pIdx = headerText.search(/plant|machinery/);
  if (pIdx >= 0) colPositions.push({ key: "plant", idx: pIdx });
  const hIdx = headerText.search(/freehold|land|premises|property/);
  if (hIdx >= 0) colPositions.push({ key: "freehold", idx: hIdx });
  colPositions.sort((a, b) => a.idx - b.idx);
  const cols = colPositions.map((c) => c.key);

  if (cols.length === 0) return null;

  let mode: "none" | "cost" | "dep" = "none";
  let lastCostNums: number[] | null = null;
  let lastDepNums: number[] | null = null;

  for (const line of note1Lines) {
    if (
      /^(?:cost|at cost)\b/i.test(line) &&
      !/brought|carried|as at/i.test(line)
    ) {
      mode = "cost";
      continue;
    }
    if (
      /^(?:accumulated\s+)?depreciation\b/i.test(line) &&
      !/for the year|charge|brought|carried|as at/i.test(line)
    ) {
      mode = "dep";
      continue;
    }
    if (/^net book value/i.test(line)) {
      mode = "none";
      continue;
    }

    if (
      (mode === "cost" || mode === "dep") &&
      /^(?:as at|at\s+\d|cost carried forward|depreciation carried forward)/i.test(
        line,
      )
    ) {
      const stripped = line
        .replace(/^(?:as at|at)\s+\d{1,2}\s+[a-z]+\s+\d{4}/i, "")
        .replace(/^(?:cost|depreciation)\s+carried\s+forward/i, "")
        .trim();
      const tokens = extractColumnTokens(stripped);
      const vals = tokens
        .map((t) => parseAmountToken(t))
        .filter((v): v is number => v !== null);
      if (vals.length >= cols.length) {
        if (mode === "cost") lastCostNums = vals;
        else lastDepNums = vals;
      }
    }
  }

  if (!lastCostNums && !lastDepNums) return null;

  const out: PriorNote1Breakdown = {};
  for (let i = 0; i < cols.length; i++) {
    const key = cols[i]!;
    const costCfPence = Math.max(0, lastCostNums?.[i] ?? 0);
    const depCfPence = Math.max(0, lastDepNums?.[i] ?? 0);
    if (costCfPence > 0 || depCfPence > 0) {
      out[key] = { costCfPence, depCfPence };
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

const NOTE8_PATTERNS: Array<{ key: string; patterns: RegExp[] }> = [
  {
    key: "directors_remuneration",
    patterns: [/^directors['’]?\s*(?:remuneration|salaries)\b/i],
  },
  {
    key: "salaries",
    patterns: [/^(?:salaries and wages|wages and salaries|staff costs)\b/i],
  },
  { key: "subcontractors", patterns: [/^subcontractors?\b/i] },
  {
    key: "accountancy",
    patterns: [/^accountancy(?: and audit| fees)?\b/i],
  },
  {
    key: "consultancy",
    patterns: [/^(?:management\s*(?:&|and)\s*)?consultancy(?: fees)?\b/i],
  },
  {
    key: "legal_professional",
    patterns: [/^legal and professional(?: charges| fees)?\b/i],
  },
  {
    key: "rent_rates",
    patterns: [/^rent(?: and rates)?\b/i, /^premises\b/i],
  },
  {
    key: "advertising",
    patterns: [/^advertising(?: and promotions)?\b/i],
  },
  {
    key: "bank_charges",
    patterns: [
      /^bank(?:,?\s*credit card|\s*(?:&|and)\s*card)?\s*(?:and other financial )?charges\b/i,
    ],
  },
  {
    key: "depreciation",
    patterns: [/^depreciation(?: charge)?\b/i],
  },
  { key: "insurance", patterns: [/^(?:general )?insurance\b/i] },
  {
    key: "finance",
    patterns: [/^finance costs?\b/i, /^interest on loan\b/i],
  },
  {
    key: "travel",
    patterns: [
      /^(?:general )?travel(?: and subsistence| expenses)?\b/i,
      /^motor(?: and travel| expenses| running)?\b/i,
    ],
  },
  { key: "fuel", patterns: [/^(?:fuel|petrol and oil)\b/i] },
  {
    key: "admin_office",
    patterns: [
      /^administration and office(?: expenses)?\b/i,
      /^telephone(?:,?\s*fax|\s*(?:&|and)\s*internet|\s*and\s*broadband)?\b/i,
      /^(?:it|computer|software)(?:\s*(?:&|and)\s*\w+)?\s*(?:costs?|expenses?)?\b/i,
      /^(?:printing,?\s*)?postage(?:,?\s*(?:&|and)\s*stationery)?\b/i,
      /^stationery(?:\s*(?:&|and)\s*postage)?\b/i,
    ],
  },
  {
    key: "admin_expenses",
    patterns: [
      /^other administrative expenses\b/i,
      /^sundry(?: expenses)?\b/i,
      /^subscriptions?\b/i,
      /^repairs(?:\s*(?:&|and)\s*(?:maintenance|renewals))?\b/i,
      /^(?:light\s*(?:&|and)\s*heat|utilities)\b/i,
      /^(?:staff\s*)?(?:training|welfare)\b/i,
      /^entertaining\b/i,
      /^cleaning\b/i,
      /^general expenses\b/i,
    ],
  },
];

export function extractComparativesFromAccountsPages(
  pages: string[],
): PriorYearComparatives {
  const out: PriorYearComparatives = { ...EMPTY_COMPARATIVES };
  const allText = pages.join("\n");
  const allLines = splitCleanLines(allText);

  const isIndexOrReportPage = (p: string) =>
    /index to the financial statements|table of contents|report of the director|directors['’]?\s*report|accountants['’]?\s*report|statement of directors?['’]?\s*responsibilities/i.test(
      p,
    );

  // Match the actual Balance Sheet / Statement of Financial Position page — never the Director's Report or Index
  const bsPage =
    pages.find(
      (p) =>
        !isIndexOrReportPage(p) &&
        /(?:balance sheet|statement of financial position)/i.test(p) &&
        (/current assets/i.test(p) ||
          /net current assets/i.test(p) ||
          /total net assets/i.test(p) ||
          /capital and reserves/i.test(p) ||
          /represented by/i.test(p)),
    ) ??
    pages.find(
      (p) =>
        !isIndexOrReportPage(p) &&
        /fixed assets/i.test(p) &&
        /current assets/i.test(p) &&
        /(?:represented by|capital and reserves)/i.test(p),
    ) ??
    "";

  const plPage =
    pages.find(
      (p) =>
        !isIndexOrReportPage(p) &&
        /(?:profit and loss account|income statement)/i.test(p) &&
        (/turnover/i.test(p) || /gross profit/i.test(p)),
    ) ?? "";

  const firstNotesIdx = pages.findIndex(
    (p) =>
      !isIndexOrReportPage(p) &&
      (/notes to the (?:accounts|financial statements)/i.test(p) ||
        /1\.\)?\s*tangible/i.test(p)),
  );
  const notesText =
    firstNotesIdx >= 0 ? pages.slice(firstNotesIdx).join("\n") : "";

  const bsLines = bsPage ? splitCleanLines(bsPage) : allLines;
  const plLines = plPage ? splitCleanLines(plPage) : allLines;
  const notesLines = notesText ? splitCleanLines(notesText) : allLines;

  // --- BALANCE SHEET ---
  const repIdx = bsLines.findIndex((l) =>
    /^(?:represented by|capital and reserves)\b/i.test(l),
  );
  const assetsAndLiabLines = repIdx >= 0 ? bsLines.slice(0, repIdx) : bsLines;
  const equityLines = repIdx >= 0 ? bsLines.slice(repIdx) : bsLines;

  out.fixedAssetsPence = extractAmountFromLines(
    assetsAndLiabLines,
    [/^fixed assets\b/i, /^tangible(?: fixed)? assets\b/i],
    { expectedNote: 1 },
  );
  const bsOtherDebtors = extractAmountFromLines(
    assetsAndLiabLines,
    [
      /^other debtors\b/i,
      /^debtors\s*[:—–-]?\s*amounts?\s*(?:falling\s*)?due within\b/i,
      /^debtors\b/i,
    ],
    { expectedNote: 2 },
  );
  const unpaidShareAsset = extractAmountFromLines(assetsAndLiabLines, [
    /^(?:called up )?share capital(?: not paid)?\b/i,
  ]);
  out.otherDebtorsPence =
    bsOtherDebtors != null || unpaidShareAsset != null
      ? (bsOtherDebtors ?? 0) + (unpaidShareAsset ?? 0)
      : null;
  out.cashAtBankPence = extractAmountFromLines(assetsAndLiabLines, [
    /^cash at bank(?: and in hand)?\b/i,
    /^bank and cash\b/i,
  ]);
  const credWithin = extractAmountFromLines(
    assetsAndLiabLines,
    [
      /^creditors\s*[:—–-]?\s*amounts?\s*(?:falling\s*)?due within\s*(?:1|one)\s*year\b/i,
      /^creditors\s*[:—–-]?\s*(?:falling\s*)?due within\s*(?:1|one)\s*year\b/i,
      /^total creditors due within\s*(?:1|one)\s*year\b/i,
    ],
    { expectedNote: 3 },
  );
  out.creditorsWithinOneYearPence =
    credWithin != null ? Math.abs(credWithin) : null;

  const credAfter = extractAmountFromLines(
    assetsAndLiabLines,
    [
      /^creditors\s*[:—–-]?\s*(?:amounts?\s*(?:falling\s*)?)?due after\s*(?:more than\s*)?(?:1|one)\s*year\b/i,
      /^total creditors due after\s*(?:more than\s*)?(?:1|one)\s*year\b/i,
    ],
    { expectedNote: 4 },
  );
  out.creditorsAfterOneYearPence =
    credAfter != null ? Math.abs(credAfter) : null;

  out.shareCapitalPence = extractAmountFromLines(
    equityLines,
    [/^(?:called up )?share capital\b/i],
    { expectedNote: 5 },
  );
  out.profitAndLossReservePence = extractAmountFromLines(
    equityLines,
    [
      /^profit and loss (?:reserve|account)\b/i,
      /^retained (?:earnings|profit)\b/i,
    ],
    { expectedNote: 6 },
  );

  // --- PROFIT AND LOSS ACCOUNT ---
  out.turnoverPence = extractAmountFromLines(
    plLines,
    [/^turnover(?:\s*\/\s*sales)?\b/i, /^revenue\b/i],
    { expectedNote: 7 },
  );
  const cos = extractAmountFromLines(plLines, [/^cost of sales\b/i]);
  out.costOfSalesPence = cos != null ? Math.abs(cos) : null;
  const admin = extractAmountFromLines(
    plLines,
    [/^administrative expenses\b/i, /^operating expenses\b/i],
    { expectedNote: 8 },
  );
  out.adminExpensesPence = admin != null ? Math.abs(admin) : null;
  const tax = extractAmountFromLines(
    plLines,
    [/^taxation\b/i, /^tax on profit\b/i],
    { expectedNote: 9 },
  );
  out.taxationPence = tax != null ? Math.abs(tax) : null;
  const div = extractAmountFromLines(
    plLines,
    [/^dividends?(?:\s+paid)?\b/i],
    { expectedNote: 10 },
  );
  out.dividendsPence = div != null ? Math.abs(div) : null;

  // --- NOTE 1: TANGIBLE FIXED ASSETS ---
  const note1Lines = sliceBetween(
    notesLines,
    /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})?\s*[:—–-]?\s*tangible(?: fixed)? assets/i,
    /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*(?:other\s*)?(?:debtors?|intangible|creditors|stocks)/i,
  );
  const parsedNote1 = parseNote1FromLines(note1Lines);
  if (parsedNote1) {
    out.priorNote1 = parsedNote1;
    // Link Note 1 total NBV back to Balance Sheet Fixed Assets when BS line was missing
    const note1TotalNbv = Object.values(parsedNote1).reduce(
      (sum, cls) => sum + Math.max(0, cls.costCfPence - cls.depCfPence),
      0,
    );
    if (out.fixedAssetsPence == null && note1TotalNbv > 0) {
      out.fixedAssetsPence = note1TotalNbv;
    }
  } else if (out.fixedAssetsPence != null && out.fixedAssetsPence > 0) {
    out.priorNote1 = {
      fixtures: { costCfPence: out.fixedAssetsPence, depCfPence: 0 },
    };
  }

  // --- NOTE 2: OTHER DEBTORS ---
  const note2Lines = sliceBetween(
    notesLines,
    /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})?\s*[:—–-]?\s*(?:other\s*)?debtors?\b/i,
    /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*creditors/i,
  );
  if (note2Lines.length > 0) {
    const td = extractAmountFromLines(note2Lines, [
      /^trade debtors\b/i,
      /^trade\s*\/\s*other debtors\b/i,
    ]);
    const vatD = extractAmountFromLines(note2Lines, [/^vat\b/i]);
    const payeD = extractAmountFromLines(note2Lines, [/^paye\b/i]);
    const taxD = extractAmountFromLines(note2Lines, [/^tax debtors?\b/i]);
    const othD = extractAmountFromLines(note2Lines, [
      /^other debtors\b/i,
      /^prepayments(?: and accrued income)?\b/i,
      /^unpaid share capital\b/i,
    ]);
    if (td != null) out.priorTradeDebtorsPence = Math.abs(td);
    const sumTaxD =
      (vatD != null ? Math.abs(vatD) : 0) +
      (payeD != null ? Math.abs(payeD) : 0) +
      (taxD != null ? Math.abs(taxD) : 0);
    if (vatD != null || payeD != null || taxD != null) {
      out.priorTaxDebtorsPence = sumTaxD;
    }
    if (othD != null) out.priorOtherDebtorsDetailPence = Math.abs(othD);
  }
  const hasAnyNote2 =
    out.priorTradeDebtorsPence != null ||
    out.priorTaxDebtorsPence != null ||
    out.priorOtherDebtorsDetailPence != null;
  if (hasAnyNote2) {
    const note2Sum =
      (out.priorTradeDebtorsPence ?? 0) +
      (out.priorTaxDebtorsPence ?? 0) +
      (out.priorOtherDebtorsDetailPence ?? 0);
    if (out.otherDebtorsPence == null) {
      out.otherDebtorsPence = note2Sum;
    } else {
      const diff = out.otherDebtorsPence - note2Sum;
      if (diff > 0) {
        out.priorOtherDebtorsDetailPence =
          (out.priorOtherDebtorsDetailPence ?? 0) + diff;
      }
    }
  }

  // --- NOTE 3: CREDITORS DUE WITHIN ONE YEAR ---
  // Supports both single-line ("3.) CREDITORS: amounts falling due within one year")
  // and Digitus two-line ("3.) CREDITORS" followed by "Due within one year")
  const note3Lines = (() => {
    const singleLine = sliceBetween(
      notesLines,
      /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})?\s*[:—–-]?\s*creditors\s*[:—–-]?\s*(?:amounts?\s*(?:falling\s*)?)?due within/i,
      /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*(?:creditors|called up|share capital|provisions|profit and loss)/i,
    );
    if (singleLine.length > 0) return singleLine;
    // Two-line heading: "3.) CREDITORS" followed by "Due within one year"
    for (let i = 0; i < notesLines.length; i++) {
      if (
        /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*creditors\s*$/i.test(
          notesLines[i]!,
        )
      ) {
        const nextFew = notesLines.slice(i + 1, i + 4).join(" ");
        if (/due within/i.test(nextFew) && !/due after/i.test(notesLines[i + 1] ?? "")) {
          const rest = notesLines.slice(i + 1);
          const endIdx = rest.findIndex((l) =>
            /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*(?:creditors|called up|share capital|provisions|profit and loss)/i.test(
              l,
            ),
          );
          return endIdx < 0 ? rest : rest.slice(0, endIdx);
        }
      }
    }
    return [];
  })();

  if (note3Lines.length > 0) {
    const tc = extractAmountFromLines(note3Lines, [/^trade creditors\b/i]);
    const ct = extractAmountFromLines(note3Lines, [
      /^corporation tax\b/i,
      /^taxation\b/i,
    ]);
    const vatC = extractAmountFromLines(note3Lines, [
      /^vat\b/i,
      /^value added tax\b/i,
    ]);
    const payeC = extractAmountFromLines(note3Lines, [
      /^paye(?:\s*(?:&|and)\s*nic)?\b/i,
      /^(?:other )?taxes and social security\b/i,
      /^social security and other taxes\b/i,
    ]);
    const acc = extractAmountFromLines(note3Lines, [/^accountancy\b/i]);
    const accr = extractAmountFromLines(note3Lines, [
      /^accruals?(?:\s*(?:&|and)\s*deferred income)?\b/i,
    ]);
    const od = extractAmountFromLines(note3Lines, [/^bank overdraft\b/i]);
    const dirCurr = extractAmountFromLines(note3Lines, [
      /^directors?['’]?\s*(?:loan|current)\s*account\b/i,
      /^amounts? owed to directors?\b/i,
    ]);
    const othC = extractAmountFromLines(note3Lines, [
      /^other creditors(?:\s*\(aggregate\))?\b/i,
    ]);

    if (tc != null) out.priorTradeCreditorsPence = Math.abs(tc);
    if (ct != null) out.priorCtCreditorPence = Math.abs(ct);
    if (vatC != null) out.priorVatCreditorPence = Math.abs(vatC);
    if (payeC != null) out.priorPayeCreditorPence = Math.abs(payeC);
    if (
      acc != null ||
      accr != null ||
      od != null ||
      dirCurr != null ||
      othC != null
    ) {
      out.priorOtherCreditorsPence =
        Math.abs(acc ?? 0) +
        Math.abs(accr ?? 0) +
        Math.abs(od ?? 0) +
        Math.abs(dirCurr ?? 0) +
        Math.abs(othC ?? 0);
    }
  }
  const hasAnyNote3 =
    out.priorTradeCreditorsPence != null ||
    out.priorCtCreditorPence != null ||
    out.priorVatCreditorPence != null ||
    out.priorPayeCreditorPence != null ||
    out.priorOtherCreditorsPence != null;
  if (hasAnyNote3) {
    const note3Sum =
      (out.priorTradeCreditorsPence ?? 0) +
      (out.priorCtCreditorPence ?? 0) +
      (out.priorVatCreditorPence ?? 0) +
      (out.priorPayeCreditorPence ?? 0) +
      (out.priorOtherCreditorsPence ?? 0);
    if (out.creditorsWithinOneYearPence == null) {
      out.creditorsWithinOneYearPence = note3Sum;
    } else {
      const diff = out.creditorsWithinOneYearPence - note3Sum;
      if (diff > 0) {
        out.priorOtherCreditorsPence =
          (out.priorOtherCreditorsPence ?? 0) + diff;
      }
    }
  }

  // --- NOTE 4: CREDITORS DUE AFTER ONE YEAR ---
  const note4Lines = (() => {
    const singleLine = sliceBetween(
      notesLines,
      /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})?\s*[:—–-]?\s*creditors\s*[:—–-]?\s*(?:amounts?\s*(?:falling\s*)?)?due after/i,
      /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*(?:called up|share capital|profit and loss|reserves|employees)/i,
    );
    if (singleLine.length > 0) return singleLine;
    for (let i = 0; i < notesLines.length; i++) {
      if (
        /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*creditors\s*$/i.test(
          notesLines[i]!,
        )
      ) {
        const nextFew = notesLines.slice(i + 1, i + 4).join(" ");
        if (/due after/i.test(nextFew)) {
          const rest = notesLines.slice(i + 1);
          const endIdx = rest.findIndex((l) =>
            /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*(?:called up|share capital|profit and loss|reserves|employees)/i.test(
              l,
            ),
          );
          return endIdx < 0 ? rest : rest.slice(0, endIdx);
        }
      }
    }
    return [];
  })();

  if (note4Lines.length > 0) {
    const bankLoan = extractAmountFromLines(note4Lines, [
      /^bank loans?(?:\s*\/\s*other|\s*(?:&|and)\s*hp)?\b/i,
    ]);
    const dirLoan = extractAmountFromLines(note4Lines, [
      /^director['’]?s?\s*loan\b/i,
    ]);
    if (bankLoan != null && bankLoan > 0) {
      out.priorBankLoansPence = Math.abs(bankLoan);
    }
    if (dirLoan != null && dirLoan > 0) {
      out.priorDirectorsLoanPence = Math.abs(dirLoan);
    }
  }
  const hasAnyNote4 =
    out.priorBankLoansPence != null ||
    out.priorDirectorsLoanPence != null ||
    out.priorOtherLongTermCreditorsPence != null;
  if (hasAnyNote4 && out.creditorsAfterOneYearPence == null) {
    out.creditorsAfterOneYearPence =
      (out.priorBankLoansPence ?? 0) +
      (out.priorDirectorsLoanPence ?? 0) +
      (out.priorOtherLongTermCreditorsPence ?? 0);
  }

  // Balance Sheet self-check AFTER Notes 1–4 cross-linking: Total net assets === Share capital + P&L reserve
  const bsTotalNetAssets = extractAmountFromLines(bsLines, [
    /^total net assets(?:\s*\/\s*\(liabilities\))?\b/i,
    /^net assets(?:\s*\/\s*\(liabilities\))?\b/i,
    /^total capital and reserves\b/i,
  ]);
  const computedNetAssets =
    out.fixedAssetsPence != null ||
    out.otherDebtorsPence != null ||
    out.cashAtBankPence != null
      ? (out.fixedAssetsPence ?? 0) +
        (out.otherDebtorsPence ?? 0) +
        (out.cashAtBankPence ?? 0) -
        (out.creditorsWithinOneYearPence ?? 0) -
        (out.creditorsAfterOneYearPence ?? 0)
      : null;
  const referenceNetAssets = bsTotalNetAssets ?? computedNetAssets;
  if (referenceNetAssets != null && out.shareCapitalPence != null) {
    const impliedReserve = referenceNetAssets - out.shareCapitalPence;
    if (
      out.profitAndLossReservePence == null ||
      Math.abs(out.profitAndLossReservePence - impliedReserve) > 200
    ) {
      out.profitAndLossReservePence = impliedReserve;
    }
  }

  // --- NOTE 8: ADMINISTRATIVE EXPENSES ---
  const note8Lines = sliceBetween(
    notesLines,
    /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})?\s*[:—–-]?\s*(?:administrative expenses|schedule of administrative expenses|detailed profit and loss)/i,
    /^(?:\d{1,2}\.?\)?|note\s*\d{1,2})\s*[:—–-]?\s*(?:taxation|dividends|employees|directors|share capital|related party)/i,
  );
  if (note8Lines.length > 0) {
    const note8Map: Record<string, number> = {};
    for (let i = 0; i < note8Lines.length; i++) {
      const line = note8Lines[i]!;
      for (const item of NOTE8_PATTERNS) {
        const matchedRe = item.patterns.find((re) => re.test(line));
        if (!matchedRe) continue;
        // Only check numeric continuation lines for THIS line (never re-match label on subsequent lines)
        const afterLabel = line.replace(matchedRe, "").trim();
        let tokens = extractColumnTokens(afterLabel);
        if (tokens.length === 0) {
          for (let look = 1; look <= 2 && i + look < note8Lines.length; look++) {
            const nextLine = note8Lines[i + look]?.trim() ?? "";
            if (
              nextLine &&
              nextLine.replace(/[\d£,().\s\-–—]/g, "").length === 0
            ) {
              tokens = extractColumnTokens(nextLine);
              if (tokens.length > 0) break;
            } else {
              break;
            }
          }
        }
        if (tokens.length > 0 && !/^[-–—]$/.test(tokens[0]!)) {
          const v = parseAmountToken(tokens[0]!);
          if (v != null && Math.abs(v) > 0) {
            note8Map[item.key] = (note8Map[item.key] ?? 0) + Math.abs(v);
          }
        }
        break;
      }
    }
    if (Object.keys(note8Map).length > 0) {
      out.priorNote8 = note8Map;
    }
    if (out.adminExpensesPence == null) {
      const totExp = extractAmountFromLines(note8Lines, [
        /^total expenditure\b/i,
        /^administrative expenses\s*\(aggregate\)\b/i,
      ]);
      if (totExp != null) out.adminExpensesPence = Math.abs(totExp);
    }
  }

  return out;
}
