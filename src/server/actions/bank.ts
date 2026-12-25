"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { getClient } from "@/server/actions/clients";
import { isMemoryStore } from "@/lib/env";
import { memoryStore } from "@/server/demo/store";
import {
  summariseForCorporationTax,
  summariseForSelfAssessment,
  type CategorisedLine,
  type BankCategory,
} from "@/server/bank/categorise";
import { parseBankStatementFile } from "@/server/bank/parse-statement-file";
import { parseUkStatementText } from "@/server/bank/parse-uk-statement-text";
import { parseBankCsv } from "@/server/bank/categorise";
import { summariseForYearEndAccounts } from "@/server/accounts/year-end-from-bank";
import { enrichAccountsDraftFromLedger } from "@/server/accounts/enrich-accounts-from-ledger";
import { emptyBankLedger } from "@/lib/bank-ledger";
import { parseComparatives, companiesHouseAccountsPeriod } from "@/lib/accounting-periods";
import { loadPriorYearComparatives } from "@/server/accounts/load-prior-year-comparatives";
import { matchMerchant } from "@/server/bank/merchants";
import { matchOccupationHint } from "@/lib/occupation-hints";
import { buildCategoryLabelMap } from "@/lib/bank-categories";
import { parseBankTaggedDescription } from "@/lib/bank/bank-tx-meta";
import { deskListCustomBankCategories } from "@/server/db/desk-store";
import { appendAuditEvent } from "@/server/audit/log";
import { tryGetDb } from "@/server/db";
import {
  isDeskStoreConfigured,
  deskListBankTransactions,
  deskInsertBankTransactions,
  deskDeleteBankTransactionsForClient,
  deskDeleteBankTransactionsByIds,
  deskDedupeBankTransactionsForClient,
  deskReplaceBankTransactions,
  deskUpdateBankCategory,
  deskUpdateBankCategoriesBulk,
  deskUpdateBankDescriptions,
  mapSnakeCaseRow,
} from "@/server/db/desk-store";

function mapDeskBankTransaction(row: Record<string, unknown>) {
  const mapped = mapSnakeCaseRow(row);
  const description = String(mapped.description ?? "");
  // D1 desk table has no source/confidence columns — recover cash/manual from
  // the description wire format so UI can highlight those rows.
  const manual = parseBankTaggedDescription(description).manual;
  return {
    id: String(mapped.id),
    clientId: String(mapped.clientId),
    dated: String(mapped.dated),
    description,
    amountPence: Number(mapped.amountPence),
    balancePence:
      mapped.balancePence == null ? null : Number(mapped.balancePence),
    category: String(
      mapped.category ??
        (Number(mapped.amountPence) > 0 ? "turnover" : "expense_queries"),
    ) as BankCategory,
    matchedLedgerId:
      mapped.matchedLedgerId == null ? null : String(mapped.matchedLedgerId),
    confidence: (manual ? "high" : "low") as "high" | "low",
    source: manual ? "manual" : "desk",
    createdAt: String(mapped.createdAt),
  };
}

export type BankImportResult =
  | {
      ok: true;
      lines: CategorisedLine[];
      pdfStored: boolean;
      message: string;
      provisionalHeads?: number;
      /** Dedupe keys (dated|desc|amount) already on the books — for UI highlight. */
      duplicateKeys?: string[];
      bankName?: string | null;
      addedCount?: number;
      document?: {
        id: string;
        filename: string;
        blobUrl: string;
        contentType: string;
      };
    }
  | { ok: false; error: string };

async function storeBankSourceFile(
  clientId: string,
  file: File,
  /** Books desk bucket — company tax default; VAT uploads pass `vat`. */
  category: "accounts" | "vat" | "corporation_tax" = "accounts",
): Promise<{
  id: string;
  filename: string;
  blobUrl: string;
  contentType: string;
} | null> {
  try {
    const { uploadClientDocument } = await import("@/server/actions/documents");
    const fd = new FormData();
    fd.set("clientId", clientId);
    fd.set("category", category);
    fd.set("file", file);
    const doc = await uploadClientDocument(fd);
    return {
      id: doc.id,
      filename: doc.filename,
      blobUrl: doc.blobUrl,
      contentType: doc.contentType,
    };
  } catch {
    // Import can still succeed without archival when storage is unavailable.
    return null;
  }
}

function dedupeImportLines(lines: CategorisedLine[]): CategorisedLine[] {
  const seen = new Set<string>();
  const out: CategorisedLine[] = [];
  for (const line of lines) {
    const key = `${line.dated}|${line.description}|${line.amountPence}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

export type ConvertedBankLine = {
  dated: string;
  description: string;
  amountPence: number;
  category: string;
  confidence: "high" | "medium" | "low";
};

/**
 * Convert extracted statement text → transaction rows (preview / CSV).
 * Does not write to the client ledger unless the caller also saves.
 */
export async function convertBankStatementText(input: {
  text: string;
  source?: "pdf" | "ocr" | "csv";
  /** SA occupation — biases allocation (e.g. taxi → fuel / vehicle). */
  occupation?: string | null;
}): Promise<
  | {
      ok: true;
      lines: ConvertedBankLine[];
      bankHint: string | null;
      profileId?: string;
      reconcileStatus?: "reconciled" | "not_reconciled" | "unknown";
      message: string;
    }
  | { ok: false; error: string }
> {
  try {
    await requireSession();
    const text = String(input.text ?? "").trim();
    if (!text) {
      return {
        ok: false,
        error:
          "No text could be read from that statement. Try a clearer scan or the bank CSV/Excel export.",
      };
    }

    let lines: CategorisedLine[];
    let bankHint: string | null = null;
    let profileId: string | undefined;
    let reconcileStatus: "reconciled" | "not_reconciled" | "unknown" | undefined;
    let reconcileMessage: string | undefined;
    if (input.source === "csv") {
      lines = parseBankCsv(text);
      if (input.occupation) {
        const { categoriseDescription } = await import(
          "@/server/bank/categorise"
        );
        lines = lines.map((line) => {
          const next = categoriseDescription(
            line.description,
            line.amountPence,
            input.occupation,
          );
          return { ...line, ...next };
        });
      }
    } else {
      const parsed = parseUkStatementText(text, {
        occupation: input.occupation,
      });
      lines = parsed.lines;
      bankHint = parsed.meta.bankHint;
      profileId = parsed.meta.profileId;
      reconcileStatus = parsed.meta.reconcile.status;
      reconcileMessage = parsed.meta.reconcile.message;
    }

    const session = await requireSession();
    const { applyIdentifierRules } = await import(
      "@/server/bank/merchant-identifiers"
    );
    lines = await applyIdentifierRules(
      lines,
      session.practiceId,
      input.occupation,
    );
    lines = dedupeImportLines(lines);

    if (!lines.length) {
      return {
        ok: false,
        error:
          "No transactions could be read from that statement. Check the preview text, or use the bank’s CSV/Excel export.",
      };
    }

    const badge =
      reconcileStatus === "reconciled"
        ? " Reconciled."
        : reconcileStatus === "not_reconciled"
          ? ` ${reconcileMessage ?? "Not reconciled."}`
          : "";

    return {
      ok: true,
      lines,
      bankHint,
      profileId,
      reconcileStatus,
      message: `Converted ${lines.length} transaction${lines.length === 1 ? "" : "s"}${bankHint ? ` (${bankHint})` : ""}.${badge} Download CSV or save to this client’s books.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not convert that statement.",
    };
  }
}

/**
 * Parse a statement file to categorised lines without saving to Books.
 * Used by VAT “pull from Books” after the accountant picks statement files.
 */
export async function previewBankStatementLines(formData: FormData): Promise<{
  ok: true;
  lines: ConvertedBankLine[];
  source: "csv" | "spreadsheet" | "pdf" | "ocr";
} | { ok: false; error: string }> {
  try {
    await requireSession();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { ok: false, error: "Choose a statement file." };
    }
    const parsed = await parseBankStatementFile(file);
    if (!parsed.lines.length) {
      return {
        ok: false,
        error: parsed.warning || "No transactions found in that file.",
      };
    }
    return {
      ok: true,
      lines: parsed.lines.map((l) => ({
        dated: l.dated,
        description: l.description,
        amountPence: l.amountPence,
        category: l.category,
        confidence: l.confidence,
      })),
      source: parsed.source,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not read that statement.",
    };
  }
}

/** Persist already-converted lines (from the converter preview) onto the client. */
function autoAllocateAccountsHeadsOnSave(
  lines: CategorisedLine[],
  opts: {
    loans?: Array<{ name: string; repaymentCategory?: string | null }>;
    occupation?: string | null;
  },
): CategorisedLine[] {
  const loanMatchers = (opts.loans ?? [])
    .map((loan) => ({
      tokens: String(loan.name ?? "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(
          (w) =>
            w.length >= 3 &&
            !["ltd", "limited", "bank", "loan", "plc"].includes(w),
        ),
      category: loan.repaymentCategory || "loan_repayment",
    }))
    .filter((m) => m.tokens.length > 0);

  return lines.map((line) => {
    const curCat = String(line.category ?? "");
    const shouldClassify =
      curCat === "" ||
      curCat === "uncategorised" ||
      curCat === "expense_queries" ||
      curCat === "tax";

    if (!shouldClassify) return line;

    const desc = String(line.description ?? "");
    const descLower = desc.toLowerCase();
    let target: string | null = null;
    let confidence: CategorisedLine["confidence"] = line.confidence ?? "low";

    // 1) Match against client's active Loan accounts (lender name)
    if (loanMatchers.length > 0) {
      const hit = loanMatchers.find((m) =>
        m.tokens.some((tok) => descLower.includes(tok)),
      );
      if (hit) {
        target = hit.category;
        confidence = "high";
      }
    }

    // 2) Trade / occupation hint + UK merchant / HMRC / payroll / expense classifier
    if (!target) {
      const byTrade = matchOccupationHint(desc, opts.occupation);
      if (byTrade) {
        target = byTrade.category;
        confidence = byTrade.confidence;
      } else {
        const merchant = matchMerchant(desc);
        if (merchant) {
          target = merchant.category;
          confidence = merchant.confidence;
        }
      }
    }

    // 3) Refine generic HMRC tax lines into VAT / PAYE / CT settlements
    const candidate = target ?? curCat;
    if (candidate === "tax") {
      if (/\bvat\b/i.test(desc)) target = "vat_payment";
      else if (/\bpaye|nic|cumbernauld|shipley\b/i.test(desc))
        target = "paye_payment";
      else if (/\bcorp|ct|cotax\b/i.test(desc)) target = "ct_payment";
    }

    if (!target) {
      target = line.amountPence > 0 ? "turnover" : "expense_queries";
    }

    return {
      ...line,
      category: target,
      confidence,
    };
  });
}

export async function importBankConvertedLines(input: {
  clientId: string;
  lines: ConvertedBankLine[];
  filename?: string;
  source?: "pdf" | "ocr" | "csv" | "spreadsheet";
  /** SA occupation — keeps trade-biased allocation on save. */
  occupation?: string | null;
  /** Statement bank nickname — tagged onto each line for per-bank cards. */
  bankName?: string | null;
  /**
   * `replace` (default) — wipe then insert (CT / SA bank desk).
   * `merge` — append, skipping dated|description|amount duplicates (VAT desk
   * reuses CT books without wiping year-end statements).
   * `copy_replace` — delete matching dated|description|amount rows, then insert
   * all incoming lines (replace dups + add new) for the named bank.
   */
  mode?: "replace" | "merge" | "copy_replace";
}): Promise<BankImportResult> {
  try {
    const session = await requireSession();
    if (session.role === "readonly") {
      return { ok: false, error: "You do not have permission to import bank data." };
    }
    const client = await getClient(input.clientId);
    const {
      encodeBankTaggedDescription,
      normalizeBankName,
      transactionDedupeKey,
    } = await import("@/lib/bank/bank-tx-meta");
    const bankName = normalizeBankName(input.bankName) || null;

    let lines = dedupeImportLines(input.lines as CategorisedLine[]);
    if (!lines.length) {
      return { ok: false, error: "No transactions to save." };
    }
    const { applyIdentifierRules } = await import(
      "@/server/bank/merchant-identifiers"
    );
    lines = await applyIdentifierRules(
      lines,
      session.practiceId,
      input.occupation,
    );
    lines = autoAllocateAccountsHeadsOnSave(lines, {
      loans: client.deskProfile?.bankLedger?.loans,
      occupation:
        input.occupation ??
        ("industry" in client && typeof client.industry === "string"
          ? client.industry
          : null),
    });
    lines = dedupeImportLines(lines);
    const { runProvisionalHeadsOnLines } = await import(
      "@/server/bank/run-provisional-heads"
    );
    const provisional = await runProvisionalHeadsOnLines(
      lines,
      session.practiceId,
    );
    lines = provisional.lines;

    if (bankName) {
      lines = lines.map((line) => ({
        ...line,
        description: encodeBankTaggedDescription(line.description, bankName),
      }));
    }

    const parseSource = input.source ?? "pdf";
    const clientId = input.clientId;
    const mode = input.mode ?? "replace";
    const merge = mode === "merge";
    const copyReplace = mode === "copy_replace";
    const duplicateKeys: string[] = [];
    let addedCount = 0;
    let replacedCount = 0;

    if (isMemoryStore()) {
      if (copyReplace) {
        const incomingKeys = new Set(
          lines.map((line) =>
            transactionDedupeKey(line.dated, line.description, line.amountPence),
          ),
        );
        const before = memoryStore.bankTransactions.length;
        memoryStore.bankTransactions = memoryStore.bankTransactions.filter(
          (t) =>
            !(
              t.clientId === clientId &&
              incomingKeys.has(
                transactionDedupeKey(t.dated, t.description, t.amountPence),
              )
            ),
        );
        replacedCount = before - memoryStore.bankTransactions.length;
        for (const line of lines) {
          memoryStore.bankTransactions.push({
            id: crypto.randomUUID(),
            clientId,
            practiceId: session.practiceId,
            ...line,
            source: parseSource,
            createdAt: new Date().toISOString(),
          });
        }
        addedCount = lines.length;
      } else if (merge) {
        const existingKeys = new Set(
          memoryStore.bankTransactions
            .filter((t) => t.clientId === clientId)
            .map((t) =>
              transactionDedupeKey(t.dated, t.description, t.amountPence),
            ),
        );
        const toInsert: CategorisedLine[] = [];
        for (const line of lines) {
          const key = transactionDedupeKey(
            line.dated,
            line.description,
            line.amountPence,
          );
          if (existingKeys.has(key)) {
            duplicateKeys.push(key);
            continue;
          }
          existingKeys.add(key);
          toInsert.push(line);
          memoryStore.bankTransactions.push({
            id: crypto.randomUUID(),
            clientId,
            practiceId: session.practiceId,
            ...line,
            source: parseSource,
            createdAt: new Date().toISOString(),
          });
        }
        lines = toInsert;
        addedCount = toInsert.length;
      } else {
        memoryStore.bankTransactions = memoryStore.bankTransactions.filter(
          (t) => t.clientId !== clientId,
        );
        for (const line of lines) {
          memoryStore.bankTransactions.push({
            id: crypto.randomUUID(),
            clientId,
            practiceId: session.practiceId,
            ...line,
            source: parseSource,
            createdAt: new Date().toISOString(),
          });
        }
        addedCount = lines.length;
      }
    } else if (isDeskStoreConfigured()) {
      if (copyReplace) {
        const existing = (await deskListBankTransactions(clientId)) ?? [];
        const incomingKeys = new Set(
          lines.map((line) =>
            transactionDedupeKey(line.dated, line.description, line.amountPence),
          ),
        );
        const removeIds = existing
          .filter((row) =>
            incomingKeys.has(
              transactionDedupeKey(
                String(row.dated),
                String(row.description),
                Number(row.amount_pence ?? row.amountPence ?? 0),
              ),
            ),
          )
          .map((row) => String(row.id));
        if (removeIds.length) {
          replacedCount = await deskDeleteBankTransactionsByIds(
            clientId,
            removeIds,
          );
        }
        await deskInsertBankTransactions(
          lines.map((line) => ({
            client_id: clientId,
            dated: line.dated,
            description: line.description,
            amount_pence: line.amountPence,
            category: line.category,
          })),
        );
        addedCount = lines.length;
      } else if (merge) {
        const existing = (await deskListBankTransactions(clientId)) ?? [];
        const existingKeys = new Set(
          existing.map((row) =>
            transactionDedupeKey(
              String(row.dated),
              String(row.description),
              Number(row.amount_pence ?? row.amountPence ?? 0),
            ),
          ),
        );
        const toInsert = lines.filter((line) => {
          const key = transactionDedupeKey(
            line.dated,
            line.description,
            line.amountPence,
          );
          if (existingKeys.has(key)) {
            duplicateKeys.push(key);
            return false;
          }
          existingKeys.add(key);
          return true;
        });
        if (toInsert.length) {
          await deskInsertBankTransactions(
            toInsert.map((line) => ({
              client_id: clientId,
              dated: line.dated,
              description: line.description,
              amount_pence: line.amountPence,
              category: line.category,
            })),
          );
        }
        lines = toInsert;
        addedCount = toInsert.length;
      } else {
        await deskReplaceBankTransactions(
          clientId,
          lines.map((line) => ({
            client_id: clientId,
            dated: line.dated,
            description: line.description,
            amount_pence: line.amountPence,
            category: line.category,
          })),
        );
        addedCount = lines.length;
      }
    } else {
      const { getDb, hasDatabase } = await import("@/server/db");
      if (!hasDatabase()) {
        return {
          ok: false,
          error:
            "Bank storage is not configured. Contact support if this persists.",
        };
      }
      const { bankTransactions } = await import("@/server/db/schema");
      const { and, eq, inArray } = await import("drizzle-orm");
      if (copyReplace) {
        const existing = await getDb()
          .select({
            id: bankTransactions.id,
            dated: bankTransactions.dated,
            description: bankTransactions.description,
            amountPence: bankTransactions.amountPence,
          })
          .from(bankTransactions)
          .where(eq(bankTransactions.clientId, clientId));
        const incomingKeys = new Set(
          lines.map((line) =>
            transactionDedupeKey(line.dated, line.description, line.amountPence),
          ),
        );
        const removeIds = existing
          .filter((t) =>
            incomingKeys.has(
              transactionDedupeKey(t.dated, t.description, t.amountPence),
            ),
          )
          .map((t) => t.id);
        if (removeIds.length) {
          const chunkSize = 100;
          for (let i = 0; i < removeIds.length; i += chunkSize) {
            const chunk = removeIds.slice(i, i + chunkSize);
            const result = await getDb()
              .delete(bankTransactions)
              .where(
                and(
                  eq(bankTransactions.clientId, clientId),
                  inArray(bankTransactions.id, chunk),
                ),
              )
              .returning({ id: bankTransactions.id });
            replacedCount += result.length;
          }
        }
        addedCount = lines.length;
      } else if (merge) {
        const existing = await getDb()
          .select({
            dated: bankTransactions.dated,
            description: bankTransactions.description,
            amountPence: bankTransactions.amountPence,
          })
          .from(bankTransactions)
          .where(eq(bankTransactions.clientId, clientId));
        const existingKeys = new Set(
          existing.map((t) =>
            transactionDedupeKey(t.dated, t.description, t.amountPence),
          ),
        );
        lines = lines.filter((line) => {
          const key = transactionDedupeKey(
            line.dated,
            line.description,
            line.amountPence,
          );
          if (existingKeys.has(key)) {
            duplicateKeys.push(key);
            return false;
          }
          existingKeys.add(key);
          return true;
        });
        addedCount = lines.length;
      } else {
        await getDb()
          .delete(bankTransactions)
          .where(eq(bankTransactions.clientId, clientId));
        addedCount = lines.length;
      }
      const mapped = lines.map((line) => ({
        practiceId: session.practiceId,
        clientId,
        dated: line.dated,
        description: line.description,
        amountPence: line.amountPence,
        category: line.category,
        confidence: line.confidence,
        source: parseSource,
      }));
      for (let i = 0; i < mapped.length; i += 100) {
        await getDb()
          .insert(bankTransactions)
          .values(mapped.slice(i, i + 100));
      }
    }

    await appendAuditEvent({
      practiceId: session.practiceId,
      clientId,
      actorId: session.userId,
      action: "bank.statement.imported",
      entityType: "bank_transaction",
      entityId: clientId,
      detail: {
        count: lines.length,
        filename: input.filename,
        source: parseSource,
        via: "converter",
        mode,
        bankName,
        duplicates: duplicateKeys.length,
        replaced: replacedCount,
      },
    });

    revalidatePath(`/clients/${clientId}/bank`);
    revalidatePath(`/clients/${clientId}/documents`);
    revalidatePath(`/clients/${clientId}/self-assessment`);
    revalidatePath(`/clients/${clientId}/corporation-tax`);
    revalidatePath(`/clients/${clientId}/accounts-pack`);
    revalidatePath(`/clients/${clientId}/vat`);
    revalidatePath(`/self-assessment`);

    const headNote =
      provisional.created.length > 0
        ? ` Created ${provisional.created.length} review head${provisional.created.length === 1 ? "" : "s"} for material unknown payees — map each Review section to the correct accounts head.`
        : "";
    const message = copyReplace
      ? `Copied ${addedCount} transaction${addedCount === 1 ? "" : "s"} to ${bankName ?? "books"}${replacedCount ? ` · replaced ${replacedCount} already present` : ""}.${headNote}`
      : merge && addedCount === 0 && duplicateKeys.length > 0
        ? "Those transactions are already on the books — nothing new to add."
        : merge && duplicateKeys.length > 0
          ? `Saved ${addedCount} new transaction${addedCount === 1 ? "" : "s"}; ${duplicateKeys.length} already present.${headNote}`
          : `Saved ${addedCount} transaction${addedCount === 1 ? "" : "s"} to this client’s books.${headNote}`;
    return {
      ok: true,
      lines,
      pdfStored: parseSource === "pdf" || parseSource === "ocr",
      message,
      provisionalHeads: provisional.created.length,
      duplicateKeys: copyReplace ? [] : duplicateKeys,
      bankName,
      addedCount,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not save converted lines.",
    };
  }
}

export async function importBankCsv(formData: FormData): Promise<BankImportResult> {
  try {
    const session = await requireSession();
    if (session.role === "readonly") {
      return { ok: false, error: "You do not have permission to import bank data." };
    }

    const clientId = String(formData.get("clientId") ?? "");
    const client = await getClient(clientId);

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { ok: false, error: "Choose a bank statement file to upload." };
    }

    const name = file.name.toLowerCase();
    let lines: CategorisedLine[] = [];
    let parseSource: "csv" | "spreadsheet" | "pdf" | "ocr" = "csv";
    let bankHint: string | null = null;
    let parseWarning: string | undefined;

    try {
      const parsed = await parseBankStatementFile(file);
      lines = parsed.lines;
      parseSource = parsed.source;
      bankHint = parsed.bankHint;
      parseWarning = parsed.warning;
    } catch (parseErr) {
      const message =
        parseErr instanceof Error
          ? parseErr.message
          : "Could not read that statement file.";
      return { ok: false, error: message };
    }

  if (!lines.length) {
    if (
      parseSource === "pdf" ||
      parseSource === "ocr" ||
      name.endsWith(".pdf") ||
      file.type.startsWith("image/")
    ) {
      await storeBankSourceFile(clientId, file);
      revalidatePath(`/clients/${clientId}/bank`);
      revalidatePath(`/clients/${clientId}/documents`);
      return {
        ok: false,
        error:
          parseWarning ||
          "No transactions could be read from that statement. Try a clearer photo, a text-based PDF, or the bank’s CSV/Excel export.",
      };
    }
    return {
      ok: false,
      error:
        "No transactions were found in that file. For Monzo/Starling exports, use the CSV download from your bank app.",
    };
  }

  const { applyIdentifierRules } = await import(
    "@/server/bank/merchant-identifiers"
  );
  lines = await applyIdentifierRules(lines, session.practiceId);
  lines = autoAllocateAccountsHeadsOnSave(lines, {
    loans: client.deskProfile?.bankLedger?.loans,
    occupation:
      "industry" in client && typeof client.industry === "string"
        ? client.industry
        : null,
  });
  lines = dedupeImportLines(lines);
  const { runProvisionalHeadsOnLines } = await import(
    "@/server/bank/run-provisional-heads"
  );
  const provisional = await runProvisionalHeadsOnLines(
    lines,
    session.practiceId,
  );
  lines = provisional.lines;

  const merge = String(formData.get("mode") ?? "") === "merge";
  const {
    encodeBankTaggedDescription,
    extractBankNameFromFilename,
    normalizeBankName,
    transactionDedupeKey,
  } = await import("@/lib/bank/bank-tx-meta");
  const bankName =
    normalizeBankName(String(formData.get("bankName") ?? "")) ||
    normalizeBankName(bankHint) ||
    normalizeBankName(extractBankNameFromFilename(file.name)) ||
    null;
  if (bankName) {
    lines = lines.map((line) => ({
      ...line,
      description: encodeBankTaggedDescription(line.description, bankName),
    }));
  }

  const duplicateKeys: string[] = [];
  if (isMemoryStore()) {
    if (merge) {
      const existingKeys = new Set(
        memoryStore.bankTransactions
          .filter((t) => t.clientId === clientId)
          .map((t) =>
            transactionDedupeKey(t.dated, t.description, t.amountPence),
          ),
      );
      const toInsert: typeof lines = [];
      for (const line of lines) {
        const key = transactionDedupeKey(
          line.dated,
          line.description,
          line.amountPence,
        );
        if (existingKeys.has(key)) {
          duplicateKeys.push(key);
          continue;
        }
        existingKeys.add(key);
        toInsert.push(line);
        memoryStore.bankTransactions.push({
          id: crypto.randomUUID(),
          clientId,
          practiceId: session.practiceId,
          ...line,
          source: parseSource,
          createdAt: new Date().toISOString(),
        });
      }
      lines = toInsert;
    } else {
      memoryStore.bankTransactions = memoryStore.bankTransactions.filter(
        (t) => t.clientId !== clientId,
      );
      for (const line of lines) {
        memoryStore.bankTransactions.push({
          id: crypto.randomUUID(),
          clientId,
          practiceId: session.practiceId,
          ...line,
          source: parseSource,
          createdAt: new Date().toISOString(),
        });
      }
    }
  } else if (isDeskStoreConfigured()) {
    try {
      if (merge) {
        const existing = (await deskListBankTransactions(clientId)) ?? [];
        const existingKeys = new Set(
          existing.map((row) =>
            transactionDedupeKey(
              String(row.dated),
              String(row.description),
              Number(row.amount_pence ?? row.amountPence ?? 0),
            ),
          ),
        );
        const toInsert = lines.filter((line) => {
          const key = transactionDedupeKey(
            line.dated,
            line.description,
            line.amountPence,
          );
          if (existingKeys.has(key)) {
            duplicateKeys.push(key);
            return false;
          }
          existingKeys.add(key);
          return true;
        });
        if (toInsert.length) {
          await deskInsertBankTransactions(
            toInsert.map((line) => ({
              client_id: clientId,
              dated: line.dated,
              description: line.description,
              amount_pence: line.amountPence,
              category: line.category,
            })),
          );
        }
        lines = toInsert;
      } else {
        await deskReplaceBankTransactions(
          clientId,
          lines.map((line) => ({
            client_id: clientId,
            dated: line.dated,
            description: line.description,
            amount_pence: line.amountPence,
            category: line.category,
          })),
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not save bank transactions.";
      return { ok: false, error: message };
    }
  } else {
    const { getDb, hasDatabase } = await import("@/server/db");
    if (!hasDatabase()) {
      return {
        ok: false,
        error:
          "Bank storage is not configured. Contact support if this persists.",
      };
    }
    const { bankTransactions } = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");
    if (merge) {
      const existing = await getDb()
        .select({
          dated: bankTransactions.dated,
          description: bankTransactions.description,
          amountPence: bankTransactions.amountPence,
        })
        .from(bankTransactions)
        .where(eq(bankTransactions.clientId, clientId));
      const existingKeys = new Set(
        existing.map((t) => `${t.dated}|${t.description}|${t.amountPence}`),
      );
      lines = lines.filter((line) => {
        const key = `${line.dated}|${line.description}|${line.amountPence}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
    } else {
      await getDb()
        .delete(bankTransactions)
        .where(eq(bankTransactions.clientId, clientId));
    }
    const chunkSize = 100;
    const mapped = lines.map((line) => ({
      practiceId: session.practiceId,
      clientId,
      dated: line.dated,
      description: line.description,
      amountPence: line.amountPence,
      category: line.category,
      confidence: line.confidence,
      source: parseSource,
    }));
    for (let i = 0; i < mapped.length; i += chunkSize) {
      await getDb()
        .insert(bankTransactions)
        .values(mapped.slice(i, i + chunkSize));
    }
  }

  const document = await storeBankSourceFile(clientId, file);

  const needsConfirm = lines.filter(
    (l) =>
      l.confidence === "low" ||
      l.category === "expense_queries" ||
      l.category === "uncategorised",
  ).length;

  await appendAuditEvent({
    practiceId: session.practiceId,
    clientId,
    actorId: session.userId,
    action: "bank.statement.imported",
    entityType: "bank_transaction",
    entityId: clientId,
    detail: {
      count: lines.length,
      filename: file.name,
      documentId: document?.id,
      source: parseSource,
      bankHint,
      needsConfirm,
    },
  });

  revalidatePath(`/clients/${clientId}/bank`);
  revalidatePath(`/clients/${clientId}/documents`);
  revalidatePath(`/clients/${clientId}/self-assessment`);
  revalidatePath(`/clients/${clientId}/corporation-tax`);
  revalidatePath(`/clients/${clientId}/accounts-pack`);
  revalidatePath(`/clients/${clientId}/vat`);

  const bankBit = bankName ? ` (${bankName})` : bankHint ? ` (${bankHint})` : "";
  const confirmBit =
    needsConfirm > 0
      ? ` ${needsConfirm} line${needsConfirm === 1 ? "" : "s"} need review / client confirmation.`
      : "";
  const warnBit = parseWarning ? ` ${parseWarning}` : "";
  const headBit =
    provisional.created.length > 0
      ? ` Created ${provisional.created.length} review head${provisional.created.length === 1 ? "" : "s"} for material unknown payees — map each Review section to the correct accounts head.`
      : "";
  const mergeBit = merge
    ? duplicateKeys.length
      ? ` Merged ${lines.length} new · ${duplicateKeys.length} already present.`
      : " Merged into existing books."
    : "";

  return {
    ok: true,
    lines,
    pdfStored: parseSource === "pdf" || parseSource === "ocr",
    document: document ?? undefined,
    provisionalHeads: provisional.created.length,
    duplicateKeys,
    bankName,
    addedCount: lines.length,
    message: `Imported ${lines.length} transactions from ${file.name}${bankBit}.${confirmBit}${headBit}${warnBit}${mergeBit}`,
  };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Bank import failed. Please try again.";
    if (/row-level security|permission denied|not authorized/i.test(message)) {
      return {
        ok: false,
        error: "You do not have permission to save bank data for this client.",
      };
    }
    if (/not configured|desk storage/i.test(message)) {
      return {
        ok: false,
        error: "Bank storage is not configured yet. Please try again shortly.",
      };
    }
    return { ok: false, error: message };
  }
}

export async function listBankTransactions(clientId: string) {
  await getClient(clientId);
  if (isMemoryStore()) {
    return memoryStore.bankTransactions.filter((t) => t.clientId === clientId);
  }
  const deskRows = await deskListBankTransactions(clientId);
  if (deskRows !== null) {
    return deskRows.map((row) => mapDeskBankTransaction(row));
  }
  const db = tryGetDb();
  if (!db) return [];
  const { bankTransactions } = await import("@/server/db/schema");
  const { eq, desc } = await import("drizzle-orm");
  return db
    .select()
    .from(bankTransactions)
    .where(eq(bankTransactions.clientId, clientId))
    .orderBy(desc(bankTransactions.dated));
}

const manualTxSchema = z.object({
  clientId: z.string().min(1),
  dated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(1).max(200),
  /** Optional free-text note shown on the row “i” hover. */
  notes: z.string().trim().max(2000).optional(),
  /** Absolute pounds; sign comes from `direction`. */
  amountPounds: z.number().finite().positive().max(50_000_000),
  /** Money in → positive (income); money out → negative (expense). */
  direction: z.enum(["in", "out"]).default("out"),
  category: z.string().min(1).max(80).optional(),
});

/**
 * Add a cash / manual line to the client books. Appears in VAT, SA and CT
 * categorisers so it can be allocated to the practice’s main boxes.
 */
export async function addManualBankTransaction(
  input: z.infer<typeof manualTxSchema>,
) {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false as const, error: "Read-only access." };
  }
  const data = manualTxSchema.parse(input);
  await getClient(data.clientId);

  const { encodeManualBankDescription } = await import(
    "@/lib/bank/manual-tx-meta"
  );
  const storedDescription = encodeManualBankDescription(
    data.description,
    data.notes,
  );

  const amountPence = Math.round(data.amountPounds * 100);
  const signed =
    data.direction === "in" ? amountPence : -Math.abs(amountPence);
  const category =
    data.category?.trim() ||
    (data.direction === "in" ? "turnover" : "uncategorised");
  const id = crypto.randomUUID();

  if (isMemoryStore()) {
    memoryStore.bankTransactions.push({
      id,
      clientId: data.clientId,
      practiceId: session.practiceId,
      dated: data.dated,
      description: storedDescription,
      amountPence: signed,
      category,
      confidence: "high",
      source: "manual",
      createdAt: new Date().toISOString(),
    });
  } else if (isDeskStoreConfigured()) {
    await deskInsertBankTransactions([
      {
        id,
        client_id: data.clientId,
        dated: data.dated,
        description: storedDescription,
        amount_pence: signed,
        category,
      },
    ]);
  } else {
    const { getDb, hasDatabase } = await import("@/server/db");
    if (!hasDatabase()) {
      return { ok: false as const, error: "Bank storage is not configured." };
    }
    const { bankTransactions } = await import("@/server/db/schema");
    await getDb().insert(bankTransactions).values({
      id,
      practiceId: session.practiceId,
      clientId: data.clientId,
      dated: data.dated,
      description: storedDescription,
      amountPence: signed,
      category,
      confidence: "high",
      source: "manual",
    });
  }

  await appendAuditEvent({
    practiceId: session.practiceId,
    clientId: data.clientId,
    actorId: session.userId,
    action: "bank.manual_transaction",
    entityType: "bank_transaction",
    entityId: id,
    detail: {
      dated: data.dated,
      amountPence: signed,
      category,
      hasNotes: Boolean(data.notes?.trim()),
    },
  }).catch(() => undefined);

  revalidatePath("/clients");
  revalidatePath(`/clients/${data.clientId}`);
  revalidatePath(`/clients/${data.clientId}/vat`);
  revalidatePath(`/clients/${data.clientId}/bank`);
  revalidatePath(`/clients/${data.clientId}/self-assessment`);
  revalidatePath(`/clients/${data.clientId}/corporation-tax`);

  return {
    ok: true as const,
    id,
    amountPence: signed,
    category,
  };
}

export async function updateBankCategory(
  transactionId: string,
  category: string,
) {
  const session = await requireSession();
  let clientId: string | null = null;
  if (isMemoryStore()) {
    const row = memoryStore.bankTransactions.find((t) => t.id === transactionId);
    if (!row) throw new Error("Not found");
    row.category = category;
    row.confidence = "high";
    clientId = row.clientId;
  } else if (isDeskStoreConfigured()) {
    clientId = await deskUpdateBankCategory(transactionId, category);
    if (!clientId) throw new Error("Not found");
  } else {
    const { getDb } = await import("@/server/db");
    const { bankTransactions } = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");
    const [updated] = await getDb()
      .update(bankTransactions)
      .set({ category, confidence: "high" })
      .where(eq(bankTransactions.id, transactionId))
      .returning({ clientId: bankTransactions.clientId });
    clientId = updated?.clientId ?? null;
  }
  revalidatePath(`/clients`);
  if (clientId) {
    revalidatePath(`/clients/${clientId}/bank`);
    revalidatePath(`/clients/${clientId}/accounts-pack`);
  }
  return { ok: true, actor: session.userId };
}

/**
 * Rename the bank nickname on a set of book lines (statement card title).
 * Rewrites the `\u001eBANK\u001e` tag; bare description / amounts unchanged.
 */
export async function renameBankOnTransactions(input: {
  clientId: string;
  transactionIds: string[];
  bankName: string;
}) {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false as const, error: "Read-only access." };
  }
  await getClient(input.clientId);
  const ids = [...new Set(input.transactionIds.filter(Boolean))];
  if (!ids.length) {
    return { ok: true as const, updated: 0, bankName: "" };
  }

  const {
    encodeBankTaggedDescription,
    normalizeBankName,
    parseBankTaggedDescription,
  } = await import("@/lib/bank/bank-tx-meta");
  const bankName = normalizeBankName(input.bankName);
  if (!bankName) {
    return { ok: false as const, error: "Enter a bank name." };
  }

  const idSet = new Set(ids);
  const existing = await listBankTransactions(input.clientId);
  const patched = existing
    .filter((t) => idSet.has(t.id))
    .map((t) => {
      const meta = parseBankTaggedDescription(t.description);
      const withManual = meta.manual
        ? `${meta.description}\u001eM\u001e${(meta.notes ?? "").trim()}`
        : meta.description;
      return {
        id: t.id,
        description: encodeBankTaggedDescription(withManual, bankName),
      };
    });

  let updated = 0;
  if (isMemoryStore()) {
    for (const row of patched) {
      const tx = memoryStore.bankTransactions.find((t) => t.id === row.id);
      if (!tx || tx.clientId !== input.clientId) continue;
      tx.description = row.description;
      updated += 1;
    }
  } else if (isDeskStoreConfigured()) {
    await deskUpdateBankDescriptions(patched);
    updated = patched.length;
  } else {
    const { getDb } = await import("@/server/db");
    const { bankTransactions } = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");
    for (const row of patched) {
      const result = await getDb()
        .update(bankTransactions)
        .set({ description: row.description })
        .where(eq(bankTransactions.id, row.id))
        .returning({ id: bankTransactions.id });
      updated += result.length;
    }
  }

  revalidatePath(`/clients`);
  revalidatePath(`/clients/${input.clientId}/bank`);
  revalidatePath(`/clients/${input.clientId}/accounts-pack`);
  revalidatePath(`/clients/${input.clientId}`);
  return { ok: true as const, updated, bankName };
}

export async function updateBankCategoriesBulk(
  transactionIds: string[],
  category: string,
) {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false as const, error: "Read-only access." };
  }
  const ids = [...new Set(transactionIds.filter(Boolean))];
  if (!ids.length) {
    return { ok: true as const, updated: 0 };
  }

  let clientId: string | null = null;
  let updated = 0;

  if (isMemoryStore()) {
    for (const id of ids) {
      const row = memoryStore.bankTransactions.find((t) => t.id === id);
      if (!row) continue;
      row.category = category;
      row.confidence = "high";
      clientId = row.clientId;
      updated += 1;
    }
  } else if (isDeskStoreConfigured()) {
    clientId = await deskUpdateBankCategoriesBulk(ids, category);
    updated = ids.length;
  } else {
    const { getDb } = await import("@/server/db");
    const { bankTransactions } = await import("@/server/db/schema");
    const { eq, inArray } = await import("drizzle-orm");
    const chunkSize = 100;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const result = await getDb()
        .update(bankTransactions)
        .set({ category, confidence: "high" })
        .where(inArray(bankTransactions.id, chunk))
        .returning({ clientId: bankTransactions.clientId });
      if (result[0]?.clientId) clientId = result[0].clientId;
      updated += result.length;
    }
  }

  revalidatePath(`/clients`);
  if (clientId) {
    revalidatePath(`/clients/${clientId}/bank`);
    revalidatePath(`/clients/${clientId}/accounts-pack`);
  }
  return { ok: true as const, updated };
}

/** Delete one bank statement card’s lines (by id), leaving other banks intact. */
export async function deleteBankTransactions(input: {
  clientId: string;
  transactionIds: string[];
}) {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false as const, error: "Read-only access." };
  }
  await getClient(input.clientId);
  const ids = [...new Set(input.transactionIds.filter(Boolean))];
  if (!ids.length) {
    return { ok: true as const, removed: 0 };
  }

  let removed = 0;
  if (isMemoryStore()) {
    const idSet = new Set(ids);
    const before = memoryStore.bankTransactions.length;
    memoryStore.bankTransactions = memoryStore.bankTransactions.filter(
      (t) => !(t.clientId === input.clientId && idSet.has(t.id)),
    );
    removed = before - memoryStore.bankTransactions.length;
  } else if (isDeskStoreConfigured()) {
    removed = await deskDeleteBankTransactionsByIds(input.clientId, ids);
  } else {
    const { getDb, hasDatabase } = await import("@/server/db");
    if (!hasDatabase()) {
      return { ok: false as const, error: "Bank storage is not configured." };
    }
    const { bankTransactions } = await import("@/server/db/schema");
    const { and, eq, inArray } = await import("drizzle-orm");
    const chunkSize = 100;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const result = await getDb()
        .delete(bankTransactions)
        .where(
          and(
            eq(bankTransactions.clientId, input.clientId),
            inArray(bankTransactions.id, chunk),
          ),
        )
        .returning({ id: bankTransactions.id });
      removed += result.length;
    }
  }

  revalidatePath(`/clients`);
  revalidatePath(`/clients/${input.clientId}/bank`);
  revalidatePath(`/clients/${input.clientId}/self-assessment`);
  revalidatePath(`/clients/${input.clientId}/accounts-pack`);
  revalidatePath(`/clients/${input.clientId}`);
  return { ok: true as const, removed };
}

export async function clearBankTransactions(clientId: string) {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false as const, error: "Read-only access." };
  }
  await getClient(clientId);

  if (isMemoryStore()) {
    const before = memoryStore.bankTransactions.filter(
      (t) => t.clientId === clientId,
    ).length;
    memoryStore.bankTransactions = memoryStore.bankTransactions.filter(
      (t) => t.clientId !== clientId,
    );
    revalidatePath(`/clients/${clientId}/bank`);
    return { ok: true as const, removed: before };
  }

  if (isDeskStoreConfigured()) {
    const txs = await listBankTransactions(clientId);
    await deskDeleteBankTransactionsForClient(clientId);
    revalidatePath(`/clients/${clientId}/bank`);
    revalidatePath(`/clients/${clientId}/accounts-pack`);
    return { ok: true as const, removed: txs.length };
  }

  const { getDb, hasDatabase } = await import("@/server/db");
  if (!hasDatabase()) {
    return { ok: false as const, error: "Bank storage is not configured." };
  }
  const { bankTransactions } = await import("@/server/db/schema");
  const { eq } = await import("drizzle-orm");
  const txs = await listBankTransactions(clientId);
  await getDb()
    .delete(bankTransactions)
    .where(eq(bankTransactions.clientId, clientId));
  revalidatePath(`/clients/${clientId}/bank`);
  revalidatePath(`/clients/${clientId}/accounts-pack`);
  return { ok: true as const, removed: txs.length };
}

export async function dedupeBankTransactions(clientId: string) {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false as const, error: "Read-only access." };
  }
  await getClient(clientId);

  if (isMemoryStore()) {
    const kept = new Map<string, (typeof memoryStore.bankTransactions)[number]>();
    const toRemove: string[] = [];
    for (const tx of memoryStore.bankTransactions) {
      if (tx.clientId !== clientId) continue;
      const key = `${tx.dated}|${tx.description}|${tx.amountPence}`;
      if (!kept.has(key)) kept.set(key, tx);
      else toRemove.push(tx.id);
    }
    memoryStore.bankTransactions = memoryStore.bankTransactions.filter(
      (t) => !toRemove.includes(t.id),
    );
    revalidatePath(`/clients/${clientId}/bank`);
    return { ok: true as const, removed: toRemove.length };
  }

  if (isDeskStoreConfigured()) {
    const removed = await deskDedupeBankTransactionsForClient(clientId);
    revalidatePath(`/clients/${clientId}/bank`);
    revalidatePath(`/clients/${clientId}/accounts-pack`);
    return { ok: true as const, removed };
  }

  const db = tryGetDb();
  if (!db) {
    return { ok: false as const, error: "Bank storage is not configured." };
  }
  const txs = await listBankTransactions(clientId);
  const seen = new Map<string, string>();
  const deleteIds: string[] = [];
  for (const tx of txs) {
    const key = `${tx.dated}|${tx.description}|${tx.amountPence}`;
    if (!seen.has(key)) seen.set(key, tx.id);
    else deleteIds.push(tx.id);
  }
  if (deleteIds.length) {
    const { bankTransactions } = await import("@/server/db/schema");
    const { eq, inArray } = await import("drizzle-orm");
    await db
      .delete(bankTransactions)
      .where(inArray(bankTransactions.id, deleteIds));
  }
  revalidatePath(`/clients/${clientId}/bank`);
  revalidatePath(`/clients/${clientId}/accounts-pack`);
  return { ok: true as const, removed: deleteIds.length };
}

export async function getTaxDraftFromBank(clientId: string) {
  const client = await getClient(clientId);
  const txs = await listBankTransactions(clientId);
  const lines: CategorisedLine[] = txs.map((t) => ({
    dated: t.dated,
    description: t.description,
    amountPence: t.amountPence,
    category: t.category as BankCategory,
    confidence: (t.confidence as CategorisedLine["confidence"]) ?? "low",
  }));
  return {
    selfAssessment: summariseForSelfAssessment(lines, {
      clientType: client.type,
    }),
    corporationTax: summariseForCorporationTax(lines),
    lineCount: lines.length,
    clientType: client.type,
  };
}

export async function getYearEndAccountsDraftFromBank(
  clientId: string,
  periodStart: string,
  periodEnd: string,
) {
  const session = await requireSession();
  const client = await getClient(clientId);
  const txs = await listBankTransactions(clientId);
  const custom = await deskListCustomBankCategories(session.practiceId);
  const customCategoryLabels = buildCategoryLabelMap(custom);
  const lines: CategorisedLine[] = txs.map((t) => ({
    dated: t.dated,
    description: t.description,
    amountPence: t.amountPence,
    category: t.category,
    confidence: (t.confidence as CategorisedLine["confidence"]) ?? "low",
  }));
  const ch =
    "companiesHouse" in client ? client.companiesHouse : null;
  const poa = companiesHouseAccountsPeriod({
    incorporatedOn: ch?.incorporatedOn,
    accountsPeriodEnd: ch?.accountsPeriodEnd,
    lastAccountsMadeUpTo: ch?.lastAccountsMadeUpTo,
  });
  const savedComps = parseComparatives(
    "accountsComparatives" in client ? client.accountsComparatives : null,
  );
  const priorLoaded = await loadPriorYearComparatives({
    clientId,
    companyNumber: ch?.companyNumber ?? null,
    periodEnd,
    savedComparatives: savedComps,
  }).catch(() => ({ comparatives: savedComps }));
  const comps = priorLoaded.comparatives;
  const firstYear = poa.firstYear;
  const inPeriodTxs = txs
    .filter((t) => t.dated >= periodStart && t.dated <= periodEnd)
    .sort((a, b) => a.dated.localeCompare(b.dated));
  const hasBankInPeriod = inPeriodTxs.length > 0;
  // If no prior-year closing cash is saved yet, infer opening cash from earliest statement balance if present
  const earliestWithBal = inPeriodTxs.find(
    (t) => "balancePence" in t && typeof t.balancePence === "number",
  );
  const inferredOpeningCash =
    earliestWithBal &&
    "balancePence" in earliestWithBal &&
    typeof earliestWithBal.balancePence === "number"
      ? earliestWithBal.balancePence - earliestWithBal.amountPence
      : undefined;

  const rawLedger = client.deskProfile?.bankLedger;
  const ledger = rawLedger
    ? {
        ...emptyBankLedger(),
        ...rawLedger,
        loans: Array.isArray(rawLedger.loans) ? rawLedger.loans : [],
        assets: Array.isArray(rawLedger.assets) ? rawLedger.assets : [],
        properties: Array.isArray(rawLedger.properties)
          ? rawLedger.properties
          : [],
        debtors: Array.isArray(rawLedger.debtors) ? rawLedger.debtors : [],
        creditors: Array.isArray(rawLedger.creditors)
          ? rawLedger.creditors
          : [],
      }
    : emptyBankLedger();

  const openingCashPence = firstYear
    ? 0
    : (comps.cashAtBankPence ?? inferredOpeningCash ?? (hasBankInPeriod ? 0 : undefined));
  const retainedBroughtForwardPence = firstYear
    ? 0
    : (comps.profitAndLossReservePence ?? (hasBankInPeriod ? 0 : undefined));
  const fixedAssetsPence =
    comps.fixedAssetsPence ?? (hasBankInPeriod ? 0 : undefined);
  const shareCapitalPence =
    comps.shareCapitalPence ?? (hasBankInPeriod ? 0 : undefined);

  const draft = summariseForYearEndAccounts(lines, {
    periodStart,
    periodEnd,
    customCategoryLabels,
    openingCashPence,
    retainedBroughtForwardPence,
    fixedAssetsPence,
    creditorsAfterOneYearPence: firstYear
      ? undefined
      : (comps.creditorsAfterOneYearPence ?? undefined),
    shareCapitalPence,
  });

  return enrichAccountsDraftFromLedger(
    draft,
    ledger,
    lines.map((l) => ({
      category: l.category,
      amountPence: l.amountPence,
      dated: l.dated,
    })),
    { shareCapitalPence },
  );
}

/** Re-run clustering on the client's current ledger (after imports or cleanup). */
export async function buildProvisionalHeadsForClient(clientId: string) {
  try {
    const session = await requireSession();
    if (session.role === "readonly") {
      return { ok: false as const, error: "Read-only access." };
    }
    await getClient(clientId);
    const txs = await listBankTransactions(clientId);
    if (!txs.length) {
      return { ok: false as const, error: "No bank lines to cluster." };
    }
    const { runProvisionalHeadsOnLines } = await import(
      "@/server/bank/run-provisional-heads"
    );
    const provisional = await runProvisionalHeadsOnLines(
      txs.map((t) => ({
        description: t.description,
        amountPence: t.amountPence,
        category: t.category,
        confidence: t.confidence,
      })),
      session.practiceId,
    );
    if (!provisional.created.length) {
      return {
        ok: true as const,
        created: 0,
        message:
          "No material unknown clusters found. Thresholds: £5,000 total/single line, or 10+ lines (or 3% of statement).",
      };
    }

    // Persist reassigned categories onto existing rows.
    const byIndexCategory = new Map<string, string>();
    for (let i = 0; i < txs.length; i += 1) {
      const next = provisional.lines[i];
      if (next && next.category !== txs[i].category) {
        byIndexCategory.set(txs[i].id, next.category);
      }
    }
    const groups = new Map<string, string[]>();
    for (const [id, cat] of byIndexCategory) {
      const list = groups.get(cat) ?? [];
      list.push(id);
      groups.set(cat, list);
    }
    for (const [category, ids] of groups) {
      await updateBankCategoriesBulk(ids, category);
    }

    revalidatePath(`/clients/${clientId}/bank`);
    revalidatePath(`/clients/${clientId}/accounts-pack`);
    return {
      ok: true as const,
      created: provisional.created.length,
      message: `Created ${provisional.created.length} review head${provisional.created.length === 1 ? "" : "s"}. Map each Review section to the correct accounts head.`,
    };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Could not build provisional heads.",
    };
  }
}

/**
 * Map a provisional Review head onto a real accounts category and update
 * saved identifier rules so future statements follow.
 */
export async function mapProvisionalReviewHead(input: {
  clientId: string;
  fromCategory: string;
  toCategory: string;
}) {
  try {
    const session = await requireSession();
    if (session.role === "readonly") {
      return { ok: false as const, error: "Read-only access." };
    }
    const { isCustomCategoryId } = await import("@/lib/bank-categories");
    if (!isCustomCategoryId(input.fromCategory)) {
      return {
        ok: false as const,
        error: "Pick a Review / custom head to map.",
      };
    }
    if (!input.toCategory || input.toCategory === input.fromCategory) {
      return { ok: false as const, error: "Choose a destination accounts head." };
    }
    await getClient(input.clientId);
    const txs = await listBankTransactions(input.clientId);
    const ids = txs
      .filter((t) => t.category === input.fromCategory)
      .map((t) => t.id);
    if (ids.length) {
      await updateBankCategoriesBulk(ids, input.toCategory);
    }

    if (isDeskStoreConfigured()) {
      const { deskRetargetMerchantIdentifiers } = await import(
        "@/server/db/desk-store"
      );
      await deskRetargetMerchantIdentifiers({
        practiceId: session.practiceId,
        fromCategory: input.fromCategory,
        toCategory: input.toCategory,
      });
      const { invalidateMerchantIdentifierCache } = await import(
        "@/server/bank/merchant-identifiers"
      );
      invalidateMerchantIdentifierCache();
    }

    revalidatePath(`/clients/${input.clientId}/bank`);
    revalidatePath(`/clients/${input.clientId}/accounts-pack`);
    return {
      ok: true as const,
      moved: ids.length,
      message: `Mapped ${ids.length} line${ids.length === 1 ? "" : "s"} to the chosen head. Future matching payees will follow this rule.`,
    };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Could not map that review head.",
    };
  }
}

/**
 * Allocate a bank head to another accounts head for one accounts period.
 * Moves every bank line in [periodStart, periodEnd] tagged with `fromCategory`
 * onto `toCategory`; the live P&L and year-end draft pick it up immediately.
 */
export async function allocateBankHeadToAccounts(input: {
  clientId: string;
  periodStart: string;
  periodEnd: string;
  fromCategory: string;
  toCategory: string;
}) {
  try {
    const session = await requireSession();
    if (session.role === "readonly") {
      return { ok: false as const, error: "Read-only access." };
    }
    const isoDate = /^\d{4}-\d{2}-\d{2}$/;
    if (!isoDate.test(input.periodStart) || !isoDate.test(input.periodEnd)) {
      return { ok: false as const, error: "Set the accounting period first." };
    }
    if (input.periodStart > input.periodEnd) {
      return { ok: false as const, error: "Period start must be before period end." };
    }
    const { BANK_CATEGORIES, isCustomCategoryId } = await import(
      "@/lib/bank-categories"
    );
    const toValid =
      (BANK_CATEGORIES as string[]).includes(input.toCategory) ||
      isCustomCategoryId(input.toCategory);
    if (!toValid) {
      return { ok: false as const, error: "Choose a valid accounts head." };
    }
    if (!input.fromCategory || input.fromCategory === input.toCategory) {
      return { ok: false as const, error: "Pick a different accounts head." };
    }
    await getClient(input.clientId);
    const txs = await listBankTransactions(input.clientId);
    const ids = txs
      .filter(
        (t) =>
          t.category === input.fromCategory &&
          t.dated >= input.periodStart &&
          t.dated <= input.periodEnd,
      )
      .map((t) => t.id);
    if (ids.length) {
      await updateBankCategoriesBulk(ids, input.toCategory);
    }

    if (ids.length && isCustomCategoryId(input.fromCategory) && isDeskStoreConfigured()) {
      // Review heads: future statements with the same payees follow the mapping.
      const { deskRetargetMerchantIdentifiers } = await import(
        "@/server/db/desk-store"
      );
      await deskRetargetMerchantIdentifiers({
        practiceId: session.practiceId,
        fromCategory: input.fromCategory,
        toCategory: input.toCategory,
      });
      const { invalidateMerchantIdentifierCache } = await import(
        "@/server/bank/merchant-identifiers"
      );
      invalidateMerchantIdentifierCache();
    }

    revalidatePath(`/clients/${input.clientId}/bank`);
    revalidatePath(`/clients/${input.clientId}/accounts-pack`);
    revalidatePath(`/clients/${input.clientId}/corporation-tax`);
    return {
      ok: true as const,
      moved: ids.length,
      message: `Allocated ${ids.length} line${ids.length === 1 ? "" : "s"}.`,
    };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Could not allocate that head.",
    };
  }
}

const connectSchema = z.object({
  clientId: z.string().uuid().or(z.string().min(1)),
  provider: z.enum(["truelayer", "plaid", "gocardless"]).default("truelayer"),
});

/** Placeholder for Open Banking OAuth — records intent until provider keys are set */
export async function requestBankConnect(input: z.infer<typeof connectSchema>) {
  const session = await requireSession();
  const data = connectSchema.parse(input);
  await getClient(data.clientId);

  const hasKey =
    (data.provider === "truelayer" && process.env.TRUELAYER_CLIENT_ID) ||
    (data.provider === "plaid" && process.env.PLAID_CLIENT_ID) ||
    (data.provider === "gocardless" && process.env.GOCARDLESS_SECRET_ID);

  await appendAuditEvent({
    practiceId: session.practiceId,
    clientId: data.clientId,
    actorId: session.userId,
    action: "bank.connect.requested",
    entityType: "bank_connection",
    entityId: data.clientId,
    detail: { provider: data.provider, configured: Boolean(hasKey) },
  });

  if (!hasKey) {
    return {
      ok: false as const,
      message: `Add ${data.provider.toUpperCase()} credentials to enable live Open Banking. CSV/PDF upload works today.`,
      docsPath: "/docs/bank-open-banking.md",
    };
  }

  // Live redirect URL would be built here with provider SDK
  return {
    ok: true as const,
    message: "Provider keys detected — complete OAuth in the provider dashboard integration next.",
    authorizeUrl: null as string | null,
  };
}
