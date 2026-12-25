/**
 * Parse UK bank statement plain text into dated / description / amount lines.
 *
 * Inspired by open-source UK parsers (SporadicLemon/statement-parser profiles,
 * boscorat/bank_statement_parser pdfplumber pipelines) but implemented in-process
 * for HydraTax’s Next.js runtime — no Python sidecar.
 */

import {
  categoriseDescription,
  normaliseDate,
  parseMoneyToPence,
  type CategorisedLine,
} from "@/server/bank/categorise";
import {
  detectBankProfile,
  type BankProfile,
  type BankProfileId,
} from "@/server/bank/profiles";
import {
  extractStatementBalances,
  reconcileStatement,
  type ReconcileResult,
} from "@/server/bank/reconcile";

export type ParsedStatementMeta = {
  bankHint: string | null;
  profileId: BankProfileId;
  rawLineCount: number;
  reconcile: ReconcileResult;
};

export type ParseUkStatementResult = {
  lines: CategorisedLine[];
  meta: ParsedStatementMeta;
};

const SKIP_LINE =
  /^(opening balance|closing balance|balance (brought|carried) forward|total|continued|page \d|statement (period|date)|account (number|name)|sort code|iban|bic|available balance|money in|money out|payments? (in|out)|transaction(s)?|date\s+description|your (transactions|statement))/i;

const DATE_DMY = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/;
const DATE_DMY_SPACE = /(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{2,4})/i;
const MONEY =
  /-?£?\s*-?\(?\d{1,3}(?:,\d{3})*(?:\.\d{2})\)?(?:\s*(?:CR|DR))?|-?£?\s*-?\d+(?:\.\d{2})(?:\s*(?:CR|DR))?/i;

const WRAPPED_DM = /^(\d{2}\/\d{2})(?:\s+(.*))?$/;
const WRAPPED_YEAR = /^\/(\d{4})(?:\s+(.*))?$/;
const PAGE_FOOTER = /^page\s+\d+\s+of\s+\d+$/i;
const STATEMENT_TAIL_DISCLAIMER =
  /^(need to view older transactions|barclays bank uk plc\.|if you have registered for online statements)/i;
const TX_TYPE_HEADER =
  /^(counter credit|funds transfer|debit|credit|direct debit|standing order|bill payment|cash machine|card payment|cheque|bank giro credit|faster payment|transfer|interest|charge|fee|other|credit payment)$/i;

/**
 * Parse statements where the narrow Date column wraps `DD/MM/YYYY` across
 * lines (`DD/MM` on one line, `/YYYY` on a later line), e.g. Barclays Online
 * Banking "Print Transactions" PDF exports.
 *
 * Amounts in these exports carry an explicit sign (`-£50.00` = out, `£3,253.30`
 * = in) followed by the running balance (`£3,260.34`).
 */
function parseWrappedDateBlocks(
  rawLines: string[],
  opts?: { occupation?: string | null },
): {
  lines: CategorisedLine[];
  openingPence: number | null;
  closingPence: number | null;
} | null {
  let dmCount = 0;
  let yearCount = 0;
  for (const l of rawLines) {
    if (WRAPPED_DM.test(l)) dmCount += 1;
    if (WRAPPED_YEAR.test(l)) yearCount += 1;
  }
  if (dmCount < 2 || yearCount < 2) return null;

  const cleaned = rawLines.filter((l) => !PAGE_FOOTER.test(l));
  const out: CategorisedLine[] = [];
  const balances: Array<{ amountPence: number; balancePence: number }> = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const dmMatch = cleaned[i].match(WRAPPED_DM);
    if (!dmMatch) continue;

    const dm = dmMatch[1];
    const headText = (dmMatch[2] ?? "").trim();
    const prevType =
      i > 0 && TX_TYPE_HEADER.test(cleaned[i - 1]) ? cleaned[i - 1].trim() : "";

    // Gather lines belonging to this transaction until the next transaction header or DD/MM.
    let year: string | null = null;
    const descParts: string[] = [];
    let amountPence = 0;
    let balancePence: number | null = null;

    if (headText) {
      const headMoney = [
        ...headText.matchAll(
          /(-?£\s*\d{1,3}(?:,\d{3})*\.\d{2}|-?£\s*\d+\.\d{2})/g,
        ),
      ];
      if (headMoney.length >= 1) {
        const before = headText.slice(0, headMoney[0].index).trim();
        if (before) descParts.push(before);
        amountPence = parseMoneyToPence(headMoney[0][0]);
        if (headMoney.length >= 2) {
          balancePence = parseMoneyToPence(
            headMoney[headMoney.length - 1][0],
          );
        }
      } else {
        descParts.push(headText);
      }
    }

    let j = i + 1;
    while (j < cleaned.length) {
      let cur = cleaned[j];
      if (STATEMENT_TAIL_DISCLAIMER.test(cur)) {
        j = cleaned.length;
        break;
      }
      if (WRAPPED_DM.test(cur)) break;
      if (
        TX_TYPE_HEADER.test(cur) &&
        j + 1 < cleaned.length &&
        WRAPPED_DM.test(cleaned[j + 1])
      ) {
        break;
      }

      const yrMatch = cur.match(WRAPPED_YEAR);
      if (yrMatch && !year) {
        year = yrMatch[1];
        cur = (yrMatch[2] ?? "").trim();
        if (!cur) {
          j += 1;
          continue;
        }
      }

      // Check for money figures on this line (usually `<description> -£50.00 £7.04`)
      const moneyHits = [
        ...cur.matchAll(
          /(-?£\s*\d{1,3}(?:,\d{3})*\.\d{2}|-?£\s*\d+\.\d{2})/g,
        ),
      ];
      if (moneyHits.length >= 1 && amountPence === 0) {
        const firstHit = moneyHits[0];
        const beforeMoney = cur.slice(0, firstHit.index).trim();
        if (beforeMoney) descParts.push(beforeMoney);
        amountPence = parseMoneyToPence(firstHit[0]);
        if (moneyHits.length >= 2) {
          balancePence = parseMoneyToPence(moneyHits[moneyHits.length - 1][0]);
        }
        j += 1;
        continue;
      }

      if (!SKIP_LINE.test(cur)) {
        descParts.push(cur);
      }
      j += 1;
    }

    i = j - 1;
    if (!year || !amountPence) continue;
    const dated = toIsoDate(`${dm}/${year}`);
    if (!dated) continue;

    const rawDesc = descParts.join(" ").replace(/\s{2,}/g, " ").trim();
    const description =
      rawDesc.length >= 2 ? rawDesc : prevType || "Bank transaction";

    const { category, confidence } = categoriseDescription(
      description,
      amountPence,
      opts?.occupation,
    );
    out.push({
      dated,
      description,
      amountPence,
      category,
      confidence,
    });
    if (balancePence !== null) {
      balances.push({ amountPence, balancePence });
    }
  }

  if (out.length === 0) return null;

  // Determine opening & closing balance (Barclays printouts are reverse-chronological).
  let openingPence: number | null = null;
  let closingPence: number | null = null;
  if (balances.length >= 2) {
    const first = balances[0];
    const last = balances[balances.length - 1];
    // Reverse-chronological: first row's balance is closing, last row's balance - last movement is opening.
    const reverseMatch =
      first.balancePence - first.amountPence === balances[1].balancePence;
    if (reverseMatch) {
      closingPence = first.balancePence;
      openingPence = last.balancePence - last.amountPence;
    } else {
      openingPence = first.balancePence - first.amountPence;
      closingPence = last.balancePence;
    }
  }

  return { lines: out, openingPence, closingPence };
}

/** @deprecated use detectBankProfile — kept for call sites expecting a label */
export function detectBank(text: string): string | null {
  const profile = detectBankProfile(text);
  return profile.id === "generic" ? null : profile.label;
}

function toIsoDate(raw: string): string | null {
  const iso = normaliseDate(raw.trim());
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return null;
}

function moneyAtEnd(
  line: string,
  profile: BankProfile,
): { description: string; amountPence: number } | null {
  // Prefer the last money token (amount / balance often trail the narrative).
  const matches = [...line.matchAll(new RegExp(MONEY.source, "g"))];
  if (!matches.length) return null;
  const last = matches[matches.length - 1];
  const amountRaw = last[0];
  const amountPence = parseMoneyToPence(amountRaw);
  if (!amountPence) return null;

  let description = line.slice(0, last.index).trim();
  // If there are two trailing amounts (amount + balance), movement is usually penultimate.
  if (
    matches.length >= 2 &&
    (profile.moneyColumns === "amount_then_balance" ||
      profile.moneyColumns === "single_amount")
  ) {
    const pen = matches[matches.length - 2];
    const penAmt = parseMoneyToPence(pen[0]);
    if (penAmt !== 0 && pen.index != null && pen.index < (last.index ?? 0)) {
      description = line.slice(0, pen.index).trim();
      return { description, amountPence: penAmt };
    }
  }
  return { description, amountPence };
}

function parseDatedLine(
  line: string,
  profile: BankProfile,
): {
  dated: string;
  description: string;
  amountPence: number;
} | null {
  const hasCreditMarker = /\bCR\b/i.test(line);
  const hasDebitMarker = /\bDR\b/i.test(line);
  const trimmed = line
    .replace(/\s+/g, " ")
    // Strip markers after noting them; sign applied below.
    .replace(/\b(\d+(?:\.\d{2})?)\s*CR\b/gi, "$1")
    .replace(/\b(\d+(?:\.\d{2})?)\s*DR\b/gi, "$1")
    .trim();
  if (!trimmed || SKIP_LINE.test(trimmed)) return null;

  let rest = trimmed;
  let dated: string | null = null;

  const dmy = trimmed.match(new RegExp(`^${DATE_DMY.source}`));
  if (dmy) {
    dated = toIsoDate(dmy[0].replace(/\./g, "/"));
    rest = trimmed.slice(dmy[0].length).trim();
  } else {
    const spaced = trimmed.match(new RegExp(`^${DATE_DMY_SPACE.source}`));
    if (spaced) {
      dated = toIsoDate(`${spaced[1]} ${spaced[2]} ${spaced[3]}`);
      rest = trimmed.slice(spaced[0].length).trim();
    } else {
      // Some PDF row rebuilds put a leading balance or code before the date.
      const embDmy = trimmed.match(DATE_DMY);
      const embSpaced = trimmed.match(DATE_DMY_SPACE);
      const hit = embDmy ?? embSpaced;
      if (hit && hit.index != null && hit.index < 24) {
        dated = toIsoDate(hit[0].replace(/\./g, "/"));
        rest = `${trimmed.slice(0, hit.index)} ${trimmed.slice(hit.index + hit[0].length)}`.trim();
      }
    }
  }
  if (!dated) return null;

  // Split money-out / money-in columns when both present near the end.
  const twoCol = rest.match(
    /^(.*?)(-?£?\s*\d[\d,]*(?:\.\d{2})?)\s+(-?£?\s*\d[\d,]*(?:\.\d{2})?)\s*$/,
  );
  if (twoCol) {
    const left = parseMoneyToPence(twoCol[2]);
    const right = parseMoneyToPence(twoCol[3]);
    let amountPence = 0;
    if (profile.moneyColumns === "in_then_out") {
      if (left !== 0 && right === 0) amountPence = Math.abs(left);
      else if (right !== 0 && left === 0) amountPence = -Math.abs(right);
      else if (left !== 0 && right !== 0) amountPence = Math.abs(left);
    } else if (profile.moneyColumns === "out_then_in") {
      if (left !== 0 && right === 0) amountPence = -Math.abs(left);
      else if (right !== 0 && left === 0) amountPence = Math.abs(right);
      else if (left !== 0 && right !== 0) amountPence = -Math.abs(left);
    } else {
      // amount_then_balance / single: first = movement, second often balance
      if (left !== 0 && right === 0) amountPence = left;
      else if (right !== 0 && left === 0) amountPence = right;
      else if (left !== 0 && right !== 0) amountPence = left;
    }
    const description = twoCol[1].trim();
    if (description && amountPence) {
      return { dated, description, amountPence };
    }
  }

  const money = moneyAtEnd(rest, profile);
  if (!money || !money.description) return null;
  let amountPence = money.amountPence;
  if (hasCreditMarker && !hasDebitMarker) amountPence = Math.abs(amountPence);
  else if (hasDebitMarker && !hasCreditMarker) amountPence = -Math.abs(amountPence);
  return {
    dated,
    description: money.description,
    amountPence,
  };
}

function mergeContinuationLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const startsWithDate =
      DATE_DMY.test(trimmed.slice(0, 12)) ||
      DATE_DMY_SPACE.test(trimmed.slice(0, 20));
    if (!startsWithDate && out.length > 0 && !SKIP_LINE.test(trimmed)) {
      // Continuation narrative — append to previous.
      out[out.length - 1] = `${out[out.length - 1]} ${trimmed}`;
      continue;
    }
    out.push(trimmed);
  }
  return out;
}

function signFromContext(
  description: string,
  amountPence: number,
  profile: BankProfile,
): number {
  if (amountPence === 0) return 0;
  // Already signed in the statement text.
  if (amountPence < 0) return amountPence;

  const d = description.toLowerCase();
  if (
    /\b(deposit|credit|salary|wages|payroll|refund|interest received|faster payments?\s*(in|from)|fp in|money in|receipt|incoming|payment from)\b/.test(
      d,
    )
  ) {
    return Math.abs(amountPence);
  }
  if (
    /\b(payment(?!\s+from)|card|dd|direct debit|standing order|withdrawal|fee|charge|purchase|pos|contactless|petrol|fuel|diesel)\b/.test(
      d,
    )
  ) {
    return -Math.abs(amountPence);
  }
  // Most unsigned PDF rows are outflows; income without keywords stays positive only if
  // the narrative clearly looks like a named inbound transfer — otherwise outflow.
  if (/\b(ltd|limited|invoice|client)\b/i.test(d) && !/\b(payment to|paid to)\b/i.test(d)) {
    return Math.abs(amountPence);
  }
  return profile.defaultUnsignedAs === "inflow"
    ? Math.abs(amountPence)
    : -Math.abs(amountPence);
}

export function parseUkStatementText(
  text: string,
  opts?: { occupation?: string | null },
): ParseUkStatementResult {
  const profile = detectBankProfile(text);
  const bankHint = profile.id === "generic" ? null : profile.label;
  const rawLines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

  const wrapped = parseWrappedDateBlocks(rawLines, opts);
  if (wrapped && wrapped.lines.length > 0) {
    const extracted = extractStatementBalances(text);
    const reconcile = reconcileStatement({
      openingPence: extracted.openingPence ?? wrapped.openingPence,
      closingPence: extracted.closingPence ?? wrapped.closingPence,
      lines: wrapped.lines,
    });
    return {
      lines: wrapped.lines,
      meta: {
        bankHint,
        profileId: profile.id,
        rawLineCount: rawLines.length,
        reconcile,
      },
    };
  }

  const merged = mergeContinuationLines(rawLines);

  const seen = new Set<string>();
  const lines: CategorisedLine[] = [];

  for (const line of merged) {
    const parsed = parseDatedLine(line, profile);
    if (!parsed) continue;
    const amountPence = signFromContext(
      parsed.description,
      parsed.amountPence,
      profile,
    );
    if (!amountPence) continue;
    const description = parsed.description
      .replace(/\s{2,}/g, " ")
      .replace(/^[\-–—|:]+/, "")
      .trim();
    if (description.length < 2) continue;

    const key = `${parsed.dated}|${description}|${amountPence}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const { category, confidence } = categoriseDescription(
      description,
      amountPence,
      opts?.occupation,
    );
    lines.push({
      dated: parsed.dated,
      description,
      amountPence,
      category,
      confidence,
    });
  }

  const balances = extractStatementBalances(text);
  const reconcile = reconcileStatement({
    openingPence: balances.openingPence,
    closingPence: balances.closingPence,
    lines,
  });

  return {
    lines,
    meta: {
      bankHint,
      profileId: profile.id,
      rawLineCount: rawLines.length,
      reconcile,
    },
  };
}
