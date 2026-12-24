"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/server/auth/session";
import { getClient } from "@/server/actions/clients";
import { getYearEndAccountsDraftFromBank } from "@/server/actions/bank";
import { saveAccountsComparatives } from "@/server/actions/accounts-comparatives";
import { listCt600Returns } from "@/server/actions/ct600";
import {
  EMPTY_COMPARATIVES,
  comparativesHaveFigures,
  type PriorNote1Breakdown,
  type PriorYearComparatives,
} from "@/lib/accounting-periods";
import {
  comparativesFromCt600Figures,
  extractComparativesFromFiledAccountsHtml,
} from "@/server/accounts/extract-filed-comparatives";
import { extractComparativesFromAccountsPages } from "@/server/accounts/parse-prior-accounts-pdf";

function shiftPeriodBackOneYear(periodStart: string, periodEnd: string) {
  const s = new Date(`${periodStart}T12:00:00Z`);
  const e = new Date(`${periodEnd}T12:00:00Z`);
  s.setUTCFullYear(s.getUTCFullYear() - 1);
  e.setUTCFullYear(e.getUTCFullYear() - 1);
  return {
    prevStart: s.toISOString().slice(0, 10),
    prevEnd: e.toISOString().slice(0, 10),
  };
}

/**
 * Bring forward all previous-year values prepared on HydraTax (bank draft + ledger + CT600)
 * into the current period's comparatives & Note 1/2/3/4/8 opening balances.
 */
export async function bringForwardPriorYearAccounts(input: {
  clientId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<{ ok: true; populatedCount: number }> {
  const session = await requireSession();
  if (session.role === "readonly") throw new Error("Forbidden");
  const client = await getClient(input.clientId);

  const { prevStart, prevEnd } = shiftPeriodBackOneYear(
    input.periodStart,
    input.periodEnd,
  );

  const prevDraft = await getYearEndAccountsDraftFromBank(
    client.id,
    prevStart,
    prevEnd,
  );

  let comps: PriorYearComparatives = { ...EMPTY_COMPARATIVES };

  if (prevDraft.lineCount > 0 || prevDraft.turnoverPence > 0) {
    const n2 = prevDraft.note2;
    const taxDeb =
      (n2?.debtors.vat ?? 0) + (n2?.debtors.paye ?? 0) + (n2?.debtors.tax ?? 0);
    const otherCred =
      (n2?.creditorsWithin.accountancy ?? 0) +
      (n2?.creditorsWithin.accruals ?? 0) +
      (n2?.creditorsWithin.bank_overdraft ?? 0) +
      (n2?.creditorsWithin.other ?? 0);

    const priorNote1: PriorNote1Breakdown | null = prevDraft.note1
      ? {
          fixtures: {
            costCfPence: prevDraft.note1.fixtures.costCarriedForwardPence,
            depCfPence: prevDraft.note1.fixtures.depCarriedForwardPence,
          },
          motor: {
            costCfPence: prevDraft.note1.motor.costCarriedForwardPence,
            depCfPence: prevDraft.note1.motor.depCarriedForwardPence,
          },
          plant: {
            costCfPence: prevDraft.note1.plant.costCarriedForwardPence,
            depCfPence: prevDraft.note1.plant.depCarriedForwardPence,
          },
          freehold: {
            costCfPence: prevDraft.note1.freehold.costCarriedForwardPence,
            depCfPence: prevDraft.note1.freehold.depCarriedForwardPence,
          },
        }
      : null;

    const priorNote8: Record<string, number> = {};
    for (const [k, v] of Object.entries(prevDraft.note8)) {
      if (v > 0) priorNote8[k] = v;
    }

    comps = {
      turnoverPence: prevDraft.turnoverPence,
      costOfSalesPence: prevDraft.costOfSalesPence,
      adminExpensesPence: prevDraft.adminExpensesPence,
      taxationPence: prevDraft.taxationPence,
      dividendsPence: prevDraft.dividendsPence,
      fixedAssetsPence: prevDraft.balanceSheet.fixedAssetsPence,
      otherDebtorsPence: prevDraft.balanceSheet.otherDebtorsPence,
      cashAtBankPence: prevDraft.balanceSheet.cashAtBankPence,
      creditorsWithinOneYearPence:
        prevDraft.balanceSheet.creditorsWithinOneYearPence,
      creditorsAfterOneYearPence:
        prevDraft.balanceSheet.creditorsAfterOneYearPence,
      shareCapitalPence: prevDraft.balanceSheet.shareCapitalPence,
      profitAndLossReservePence:
        prevDraft.balanceSheet.profitAndLossReservePence,
      priorTradeDebtorsPence: n2?.debtors.trade ?? null,
      priorTaxDebtorsPence: taxDeb > 0 ? taxDeb : null,
      priorOtherDebtorsDetailPence: n2?.debtors.other ?? null,
      priorTradeCreditorsPence: n2?.creditorsWithin.trade ?? null,
      priorCtCreditorPence:
        n2?.creditorsWithin.corporation_tax ?? prevDraft.taxationPence,
      priorVatCreditorPence: n2?.creditorsWithin.vat ?? null,
      priorPayeCreditorPence: n2?.creditorsWithin.paye ?? null,
      priorOtherCreditorsPence: otherCred > 0 ? otherCred : null,
      priorBankLoansPence: null,
      priorDirectorsLoanPence: null,
      priorOtherLongTermCreditorsPence:
        prevDraft.balanceSheet.creditorsAfterOneYearPence,
      priorNote1,
      priorNote8: Object.keys(priorNote8).length > 0 ? priorNote8 : null,
    };
  } else {
    const returns = await listCt600Returns(client.id).catch(() => []);
    const priorRet = returns.find(
      (r) =>
        r.periodEnd === prevEnd ||
        (typeof r.periodEnd === "string" &&
          r.periodEnd < input.periodStart &&
          Boolean(r.figures)),
    );
    if (priorRet?.figures && typeof priorRet.figures === "object") {
      comps = comparativesFromCt600Figures(
        priorRet.figures as Record<string, unknown>,
      );
    }
  }

  await saveAccountsComparatives({ clientId: client.id, ...comps });
  revalidatePath(`/clients/${client.id}/accounts-pack`);

  const populatedCount = Object.values(comps).filter(
    (v) =>
      (typeof v === "number" && v !== 0) ||
      (v != null && typeof v === "object"),
  ).length;
  return { ok: true, populatedCount };
}

/**
 * Upload previous year's statutory accounts (PDF or iXBRL HTML/XHTML),
 * extract all available prior-year figures (BS, P&L, Note 1, Note 2/3/4, Note 8),
 * and save them into comparatives.
 */
export async function uploadPriorYearAccounts(
  formData: FormData,
): Promise<{ ok: true; populatedCount: number; note8Count: number }> {
  const session = await requireSession();
  if (session.role === "readonly") throw new Error("Forbidden");

  const clientId = String(formData.get("clientId") ?? "").trim();
  const file = formData.get("file");
  if (!clientId || !(file instanceof File)) {
    throw new Error("Missing client or accounts file");
  }

  const client = await getClient(clientId);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const lowerName = file.name.toLowerCase();

  let comps: PriorYearComparatives = { ...EMPTY_COMPARATIVES };

  if (
    lowerName.endsWith(".html") ||
    lowerName.endsWith(".xhtml") ||
    lowerName.endsWith(".htm") ||
    file.type.includes("html")
  ) {
    const html = new TextDecoder("utf-8").decode(bytes);
    comps = extractComparativesFromFiledAccountsHtml(html, {
      preferPriorColumn: false,
    });
  } else {
    // Prefer PDF.js visual row reconstruction (keeps multi-column tables on their true rows)
    // and fall back to unpdf if PDF.js fails.
    let pages: string[] = [];
    try {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const { linesFromPdfTextItems } = await import(
        "@/lib/bank/pdf-text-items-to-lines"
      );
      const doc = await pdfjs.getDocument({
        data: bytes.slice(),
        useSystemFonts: true,
      }).promise;
      for (let i = 1; i <= doc.numPages; i += 1) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const items = (
          content.items as Array<{ str?: string; transform?: number[] }>
        )
          .filter(
            (it) => typeof it.str === "string" && Array.isArray(it.transform),
          )
          .map((it) => ({
            str: it.str!,
            transform: it.transform as number[],
          }));
        const pageText = linesFromPdfTextItems(items);
        if (pageText) pages.push(pageText);
      }
      await doc.destroy();
    } catch {
      pages = [];
    }

    if (pages.length === 0) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      const res = await extractText(pdf, { mergePages: false });
      pages = Array.isArray(res.text)
        ? res.text.map(String)
        : [String(res.text ?? "")];
    }

    comps = extractComparativesFromAccountsPages(pages);
  }

  if (comparativesHaveFigures(comps)) {
    await saveAccountsComparatives({ clientId: client.id, ...comps });
  }
  revalidatePath(`/clients/${client.id}/accounts-pack`);

  const populatedCount = Object.values(comps).filter(
    (v) =>
      (typeof v === "number" && v !== 0) ||
      (v != null && typeof v === "object"),
  ).length;
  const note8Count = comps.priorNote8
    ? Object.keys(comps.priorNote8).length
    : 0;
  return { ok: true, populatedCount, note8Count };
}
