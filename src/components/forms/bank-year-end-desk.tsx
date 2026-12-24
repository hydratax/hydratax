"use client";

import { UkDateField } from "@/components/forms/uk-date-field";
import {
  DEP_METHOD_LABELS,
  DEP_POLICY_EVENT,
  ledgerAssetClassToNote1Key,
  loadDepPolicy,
  saveDepPolicy,
  type DepMethod,
} from "@/lib/depreciation-policy";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { BankLedger, LivePlSummary } from "@/lib/bank-ledger";
import {
  BANK_CATEGORIES,
  CATEGORY_LABELS,
  customCategoryId,
  isCustomCategoryId,
} from "@/lib/bank-categories";
import {
  FRS_FACE_GROUP_LABEL,
  builtInHeadLabel,
  frsFaceGroupForCategory,
  headNeedsAllocation,
} from "@/lib/accounts-head-frs";
import {
  addManualBankTransaction,
  allocateBankHeadToAccounts,
  deleteBankTransactions,
  updateBankCategory,
} from "@/server/actions/bank";
import { listCustomBankCategories } from "@/server/actions/custom-categories";
import {
  CREDITOR_BUCKET_LABELS,
  DEBTOR_BUCKET_LABELS,
  DOUBLE_ENTRY_HEAD_LABELS,
  assetClosingNbvPence,
  creditorClosingPence,
  debtorClosingPence,
  depreciationChargePence,
  loanClosingPence,
  loanInterestForPeriodPence,
  mortgageInterestDueFromRatePence,
  mortgageInterestPaidPence,
  type CreditorBucket,
  type DebtorBucket,
  type DoubleEntryAllocation,
  type DoubleEntryHead,
} from "@/lib/bank-ledger";
import {
  bringForwardBankLedger,
  deleteBankAsset,
  deleteBankCreditor,
  deleteBankDebtor,
  deleteBankLoan,
  deleteBankProperty,
  getLivePlFromBank,
  pullPriorYearIntoBankDesk,
  setBankLedgerPeriod,
  setCapitalAllowances,
  setUnpaidShareCapital,
  upsertBankAsset,
  upsertBankCreditor,
  upsertBankDebtor,
  upsertBankLoan,
  upsertBankProperty,
} from "@/server/actions/bank-ledger";
import { mainRateFirstYearAllowancePercent } from "@/server/hmrc/ct600/capital-allowances-rates";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { AddressFields } from "@/components/forms/address-fields";
import { addressPartsDisplay } from "@/lib/address-parts";
import { messageFromUnknown } from "@/lib/action-error";

function gbp(pence: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(pence / 100);
}

function poundsInputToPence(raw: string): number {
  const n = Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

type TxLine = {
  id: string;
  description: string;
  category: string;
  amountPence: number;
  dated: string;
};

export function BankYearEndDesk({
  clientId,
  clientSlug,
  initialLedger,
  initialPl,
  periodStart: initialStart,
  periodEnd: initialEnd,
  transactions,
}: {
  clientId: string;
  clientSlug: string;
  initialLedger: BankLedger;
  initialPl: LivePlSummary;
  periodStart: string;
  periodEnd: string;
  transactions: TxLine[];
}) {
  const router = useRouter();
  const [ledger, setLedger] = useState(initialLedger);
  const [pl, setPl] = useState(initialPl);
  const [periodStart, setPeriodStart] = useState(initialStart);
  const [periodEnd, setPeriodEnd] = useState(initialEnd);
  useEffect(() => {
    setPeriodStart(initialStart);
    setPeriodEnd(initialEnd);
  }, [initialStart, initialEnd]);
  const [tab, setTab] = useState<
    "heads" | "pl" | "loans" | "assets" | "properties" | "parties"
  >("heads");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const bankLines = useMemo(
    () =>
      transactions.map((t) => ({
        id: t.id,
        description: t.description,
        category: t.category,
        amountPence: t.amountPence,
        dated: t.dated,
      })),
    [transactions],
  );

  function refreshPl() {
    start(async () => {
      try {
        const res = await getLivePlFromBank(clientId);
        setLedger(res.ledger);
        setPl(res.pl);
        router.refresh();
      } catch (e) {
        setErr(messageFromUnknown(e, "Could not refresh P&L"));
      }
    });
  }

  function savePeriod() {
    setErr(null);
    start(async () => {
      try {
        const next = await setBankLedgerPeriod({
          clientId,
          periodStart,
          periodEnd,
        });
        setLedger(next);
        setMsg("Accounting period saved.");
        refreshPl();
      } catch (e) {
        setErr(messageFromUnknown(e, "Could not save period"));
      }
    });
  }

  return (
    <div className="panel space-y-5 border-sea/25 p-5">
      <FormErrorBanner error={err} />
      {msg ? (
        <p className="rounded-lg border border-sea/30 bg-sea/5 px-3 py-2 text-sm text-ink">
          {msg}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {(
          [
            ["heads", "Bank heads"],
            ["pl", "Live P&L"],
            ["parties", "Debtors & creditors"],
            ["loans", "Loan accounts"],
            ["assets", "Assets & capital allowances"],
            ["properties", "Properties & mortgages"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
              tab === id
                ? "bg-sea text-white"
                : "bg-sand text-ink-soft hover:bg-sand/80"
            }`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "heads" ? (
        <HeadsPanel
          clientId={clientId}
          bankLines={bankLines}
          periodStart={periodStart}
          periodEnd={periodEnd}
          pending={pending}
          start={start}
          onAllocated={() => refreshPl()}
        />
      ) : null}
      {tab === "pl" ? (
        <LivePlPanel pl={pl} periodStart={periodStart} periodEnd={periodEnd} />
      ) : null}
      {tab === "parties" ? (
        <PartiesPanel
          clientId={clientId}
          ledger={ledger}
          bankLines={bankLines}
          periodStart={periodStart}
          periodEnd={periodEnd}
          pending={pending}
          onSaved={(next) => {
            setLedger(next);
            refreshPl();
          }}
          onError={setErr}
          start={start}
        />
      ) : null}
      {tab === "loans" ? (
        <LoansPanel
          clientId={clientId}
          ledger={ledger}
          bankLines={bankLines}
          periodStart={periodStart}
          periodEnd={periodEnd}
          pending={pending}
          onSaved={(next) => {
            setLedger(next);
            refreshPl();
          }}
          onError={setErr}
          start={start}
        />
      ) : null}
      {tab === "assets" ? (
        <AssetsPanel
          clientId={clientId}
          ledger={ledger}
          periodStart={periodStart}
          periodEnd={periodEnd}
          pending={pending}
          onSaved={(next) => {
            setLedger(next);
            refreshPl();
          }}
          onError={setErr}
          start={start}
        />
      ) : null}
      {tab === "properties" ? (
        <PropertiesPanel
          clientId={clientId}
          ledger={ledger}
          bankLines={bankLines}
          periodStart={periodStart}
          periodEnd={periodEnd}
          pending={pending}
          onSaved={(next) => {
            setLedger(next);
            refreshPl();
          }}
          onError={setErr}
          start={start}
        />
      ) : null}
    </div>
  );
}

/** Accounts heads a bank line can be moved to (legacy / bucket heads excluded). */
const TARGET_EXCLUDED = new Set([
  "uncategorised",
  "premises",
  "professional_fees",
]);

function HeadsPanel({
  clientId,
  bankLines,
  periodStart,
  periodEnd,
  pending,
  start,
  onAllocated,
}: {
  clientId: string;
  bankLines: TxLine[];
  periodStart: string;
  periodEnd: string;
  pending: boolean;
  start: (fn: () => Promise<void>) => void;
  onAllocated: () => void;
}) {
  const [customs, setCustoms] = useState<Array<{ id: string; label: string }>>(
    [],
  );
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [busyHead, setBusyHead] = useState<string | null>(null);
  const [busyLineId, setBusyLineId] = useState<string | null>(null);
  const [expandedHeads, setExpandedHeads] = useState<Record<string, boolean>>(
    {},
  );
  const [notice, setNotice] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [newDate, setNewDate] = useState(periodEnd);
  const [newDesc, setNewDesc] = useState("");
  const [newDir, setNewDir] = useState<"in" | "out">("out");
  const [newAmount, setNewAmount] = useState("");
  const [newCategory, setNewCategory] = useState("turnover");

  useEffect(() => {
    setNewDate(periodEnd);
  }, [periodEnd]);

  useEffect(() => {
    let alive = true;
    listCustomBankCategories()
      .then((rows) => {
        if (alive) {
          setCustoms(
            rows.map((r) => ({ id: customCategoryId(r.id), label: r.label })),
          );
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const customLabel = useMemo(
    () => new Map(customs.map((c) => [c.id, c.label])),
    [customs],
  );

  const heads = useMemo(() => {
    const map = new Map<
      string,
      { category: string; count: number; total: number; lines: TxLine[] }
    >();
    for (const l of bankLines) {
      if (l.dated < periodStart || l.dated > periodEnd) continue;
      const row = map.get(l.category) ?? {
        category: l.category,
        count: 0,
        total: 0,
        lines: [],
      };
      row.count += 1;
      row.total += l.amountPence;
      row.lines.push(l);
      map.set(l.category, row);
    }
    return [...map.values()]
      .map((h) => {
        const label = isCustomCategoryId(h.category)
          ? (customLabel.get(h.category) ?? "Custom head")
          : builtInHeadLabel(h.category);
        h.lines.sort((a, b) => b.dated.localeCompare(a.dated));
        return {
          ...h,
          label,
          needs: headNeedsAllocation(h.category, label),
          group: frsFaceGroupForCategory(h.category),
        };
      })
      .sort(
        (a, b) =>
          Number(b.needs) - Number(a.needs) ||
          Math.abs(b.total) - Math.abs(a.total),
      );
  }, [bankLines, periodStart, periodEnd, customLabel]);

  const builtInTargets = BANK_CATEGORIES.filter(
    (c) => !TARGET_EXCLUDED.has(c),
  ).map((c) => ({ id: c, label: CATEGORY_LABELS[c] }));
  const customTargets = customs
    .filter((c) => !/^review:\s+/i.test(c.label.trim()))
    .map((c) => ({ id: c.id, label: c.label }));

  function allocate(head: { category: string; label: string }) {
    const to = targets[head.category] ?? "";
    if (!to || to === head.category) return;
    setNotice(null);
    setBusyHead(head.category);
    start(async () => {
      try {
        const res = await allocateBankHeadToAccounts({
          clientId,
          periodStart,
          periodEnd,
          fromCategory: head.category,
          toCategory: to,
        });
        if (res.ok) {
          setTargets((prev) => {
            const next = { ...prev };
            delete next[head.category];
            return next;
          });
          // If allocated to a creditor head, record the original heading name so Note 3 shows it
          const creditorTargets = new Set([
            "trade_creditors",
            "vat_payment",
            "paye_payment",
            "ct_payment",
            "other_creditors",
          ]);
          if (creditorTargets.has(to) && typeof window !== "undefined") {
            try {
              const k = `hydratax:note3-allocated:${clientId}:${periodStart}:${periodEnd}`;
              const existing = JSON.parse(
                window.localStorage.getItem(k) ?? "[]",
              ) as Array<{ label: string; amountPence: number; target: string }>;
              const headRow = heads.find((h) => h.category === head.category);
              const amt = Math.abs(headRow?.total ?? 0);
              const cleanLabel = head.label
                .replace(/^review:\s+/i, "")
                .replace(/\s*\(£[\d,.]+\)\s*$/i, "")
                .trim();
              const filtered = existing.filter(
                (x) => x.label.toLowerCase() !== cleanLabel.toLowerCase(),
              );
              filtered.push({
                label: cleanLabel || head.label,
                amountPence: amt,
                target: to,
              });
              window.localStorage.setItem(k, JSON.stringify(filtered));
              window.dispatchEvent(
                new CustomEvent("hydratax:note3-allocated-changed", {
                  detail: { clientId },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          setNotice(`${head.label}: ${res.message}`);
          onAllocated();
        }
      } catch {
        /* freeze — no error UI on the desk */
      } finally {
        setBusyHead(null);
      }
    });
  }

  function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault();
    const pounds = Number(String(newAmount).replace(/,/g, ""));
    if (!newDesc.trim() || !Number.isFinite(pounds) || pounds <= 0 || !newDate) {
      return;
    }
    setNotice(null);
    start(async () => {
      try {
        const res = await addManualBankTransaction({
          clientId,
          dated: newDate,
          description: newDesc.trim(),
          amountPounds: pounds,
          direction: newDir,
          category: newCategory,
        });
        if (res.ok) {
          setNewDesc("");
          setNewAmount("");
          setAddOpen(false);
          setNotice("Transaction added.");
          onAllocated();
        }
      } catch {
        /* freeze — no error UI on the desk */
      }
    });
  }

  function handleMoveSingleLine(lineId: string, toCategory: string) {
    if (!toCategory) return;
    setNotice(null);
    setBusyLineId(lineId);
    start(async () => {
      try {
        await updateBankCategory(lineId, toCategory);
        setNotice("Transaction moved.");
        onAllocated();
      } catch {
        /* freeze */
      } finally {
        setBusyLineId(null);
      }
    });
  }

  function handleDeleteLine(lineId: string) {
    setNotice(null);
    setBusyLineId(lineId);
    start(async () => {
      try {
        await deleteBankTransactions({ clientId, transactionIds: [lineId] });
        setNotice("Transaction deleted.");
        onAllocated();
      } catch {
        /* freeze */
      } finally {
        setBusyLineId(null);
      }
    });
  }

  const needing = heads.filter((h) => h.needs);
  const allocated = heads.filter((h) => !h.needs);

  function renderHead(h: (typeof heads)[number]) {
    const chosen = targets[h.category] ?? "";
    const busy = busyHead === h.category;
    const isExpanded = Boolean(expandedHeads[h.category]);
    return (
      <li key={h.category} className="px-3 py-2.5 text-sm">
        <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() =>
                setExpandedHeads((prev) => ({
                  ...prev,
                  [h.category]: !prev[h.category],
                }))
              }
              className="group flex items-center gap-1.5 text-left font-semibold text-ink hover:text-sea"
            >
              <span className="text-xs text-ink-soft" aria-hidden>
                {isExpanded ? "▾" : "▸"}
              </span>
              <span className="truncate">{h.label}</span>
            </button>
            <p className="figures mt-0.5 pl-4 text-xs text-ink-soft">
              {h.count} line{h.count === 1 ? "" : "s"} · {gbp(h.total)}{" "}
              <button
                type="button"
                onClick={() =>
                  setExpandedHeads((prev) => ({
                    ...prev,
                    [h.category]: !prev[h.category],
                  }))
                }
                className="ml-1 font-semibold text-sea hover:underline"
              >
                {isExpanded ? "Hide transactions" : "View transactions"}
              </button>
            </p>
          </div>
          <p className="text-xs text-ink-soft">
            Accounts: {FRS_FACE_GROUP_LABEL[h.group]}
          </p>
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <select
              className="input min-w-0 py-1 text-xs"
              aria-label={`Allocate ${h.label} to`}
              value={chosen}
              disabled={pending || busy}
              onChange={(e) =>
                setTargets((prev) => ({ ...prev, [h.category]: e.target.value }))
              }
            >
              <option value="">Allocate to…</option>
              <optgroup label="Accounts heads">
                {builtInTargets
                  .filter((t) => t.id !== h.category)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
              </optgroup>
              {customTargets.length > 0 ? (
                <optgroup label="Your custom heads">
                  {customTargets
                    .filter((t) => t.id !== h.category)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                </optgroup>
              ) : null}
            </select>
            <button
              type="button"
              className="btn btn-primary text-xs whitespace-nowrap"
              disabled={pending || busy || !chosen || chosen === h.category}
              onClick={() => allocate(h)}
            >
              {busy ? "Allocating…" : "Allocate"}
            </button>
          </div>
        </div>

        {isExpanded ? (
          <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-sand/20">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-sand/40 text-[11px] uppercase tracking-wide text-ink-soft">
                <tr>
                  <th className="px-3 py-2 font-semibold">Date</th>
                  <th className="px-3 py-2 font-semibold">Description</th>
                  <th className="px-3 py-2 text-right font-semibold">Amount</th>
                  <th className="px-3 py-2 font-semibold">Move head</th>
                  <th className="px-2 py-2 text-right font-semibold" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-white">
                {h.lines.map((line) => {
                  const lineBusy = busyLineId === line.id;
                  return (
                    <tr key={line.id} className="hover:bg-sand/20">
                      <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                        {line.dated}
                      </td>
                      <td className="max-w-xs truncate px-3 py-2 font-medium text-ink">
                        {line.description}
                      </td>
                      <td className="figures whitespace-nowrap px-3 py-2 text-right font-semibold text-ink">
                        {gbp(line.amountPence)}
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          className="input py-1 text-xs"
                          aria-label={`Move ${line.description} to`}
                          value={line.category}
                          disabled={pending || lineBusy}
                          onChange={(e) =>
                            handleMoveSingleLine(line.id, e.target.value)
                          }
                        >
                          <optgroup label="Accounts heads">
                            {builtInTargets.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </optgroup>
                          {customTargets.length > 0 ? (
                            <optgroup label="Your custom heads">
                              {customTargets.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.label}
                                </option>
                              ))}
                            </optgroup>
                          ) : null}
                        </select>
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          disabled={pending || lineBusy}
                          onClick={() => handleDeleteLine(line.id)}
                          className="rounded px-1.5 py-0.5 text-xs font-semibold text-ink-soft hover:bg-red-50 hover:text-red-700"
                          title="Delete transaction"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </li>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-soft">
          {heads.length === 0
            ? "No bank lines in this accounts period yet."
            : `${heads.length} head${heads.length === 1 ? "" : "s"} in this period · ${needing.length} need allocating`}
        </p>
        <div className="flex items-center gap-3">
          {notice ? <p className="text-xs font-semibold text-ok">{notice}</p> : null}
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="btn btn-secondary text-xs"
          >
            {addOpen ? "Cancel" : "+ Add transaction"}
          </button>
        </div>
      </div>

      {addOpen ? (
        <form
          onSubmit={handleAddTransaction}
          className="grid gap-3 rounded-xl border border-sea/30 bg-sea/5 p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              Date
            </label>
            <input
              type="date"
              required
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="input mt-1 w-full py-1.5 text-xs"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              Description
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Sales invoice, Rent, Accountancy fee"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="input mt-1 w-full py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              Type
            </label>
            <select
              value={newDir}
              onChange={(e) => setNewDir(e.target.value as "in" | "out")}
              className="input mt-1 w-full py-1.5 text-xs"
            >
              <option value="in">Money in (+)</option>
              <option value="out">Money out (−)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              Amount (£)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              className="input mt-1 w-full py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              Head
            </label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="input mt-1 w-full py-1.5 text-xs"
            >
              <optgroup label="Accounts heads">
                {builtInTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
              {customTargets.length > 0 ? (
                <optgroup label="Your custom heads">
                  {customTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </div>
          <div className="flex items-end justify-end sm:col-span-2 lg:col-span-6">
            <button
              type="submit"
              disabled={pending || !newDesc.trim() || !newAmount}
              className="btn btn-primary text-xs"
            >
              {pending ? "Saving…" : "Save transaction"}
            </button>
          </div>
        </form>
      ) : null}

      {needing.length > 0 ? (
        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-800">
            Needs allocation
          </p>
          <ul className="divide-y divide-line rounded-xl border border-amber-200 bg-amber-50/40">
            {needing.map(renderHead)}
          </ul>
        </section>
      ) : null}

      {allocated.length > 0 ? (
        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-soft">
            Allocated heads
          </p>
          <ul className="divide-y divide-line rounded-xl border border-line bg-white">
            {allocated.map(renderHead)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function LivePlPanel({
  pl,
  periodStart,
  periodEnd,
}: {
  pl: LivePlSummary;
  periodStart: string;
  periodEnd: string;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-line bg-white p-4">
        <p className="text-xs font-bold uppercase text-ink-soft">
          Profit &amp; loss · {periodStart} → {periodEnd}
        </p>
        <dl className="mt-3 space-y-2 text-sm">
          <Row label="Turnover" value={gbp(pl.turnoverPence)} />
          <Row label="Cost of sales" value={gbp(pl.costOfSalesPence)} />
          <Row
            label="Gross profit"
            value={gbp(pl.grossProfitPence)}
            strong
          />
          <Row label="Admin / other expenses" value={gbp(pl.expensesPence)} />
          <Row label="Depreciation (incl. assets)" value={gbp(pl.depreciationPence)} />
          <Row label="Finance costs (bank)" value={gbp(pl.financeCostsPence)} />
          <Row
            label="Mortgage interest paid (bank)"
            value={gbp(pl.mortgageInterestPaidPence)}
          />
          <Row
            label="Mortgage interest due (accrual)"
            value={gbp(pl.mortgageInterestDuePence)}
          />
          <Row
            label="Profit before tax"
            value={gbp(pl.profitBeforeTaxPence)}
            strong
          />
        </dl>
        <p className="mt-3 text-xs text-ink-soft">
          {pl.lineCount} bank lines
          {pl.uncategorisedCount
            ? ` · ${pl.uncategorisedCount} still need a category`
            : ""}
          .
        </p>
      </div>
      <div className="rounded-xl border border-line bg-white p-4">
        <p className="text-xs font-bold uppercase text-ink-soft">
          Balance sheet draft (from ledger)
        </p>
        <dl className="mt-3 space-y-2 text-sm">
          <Row label="Tangible assets (NBV)" value={gbp(pl.fixedAssetsNbvPence)} />
          <Row label="Properties (cost)" value={gbp(pl.propertyCostPence)} />
          <Row label="Loans closing" value={gbp(pl.loansClosingPence)} />
          <Row
            label="Mortgages closing"
            value={gbp(pl.mortgagesClosingPence)}
          />
        </dl>
        <p className="mt-3 text-xs text-ink-soft">
          Interest due vs paid: use the Properties tab so accrual and bank cash
          stay visible separately.
        </p>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 ${strong ? "border-t border-line pt-2 font-semibold" : ""}`}
    >
      <dt className="text-ink-soft">{label}</dt>
      <dd className="figures text-ink">{value}</dd>
    </div>
  );
}

type SplitRow = { id: string; head: DoubleEntryHead; amountStr: string };

const DEBIT_SECOND_ENTRY_HEADS: DoubleEntryHead[] = [
  "cash_at_bank",
  "cost_of_sales",
  "salaries",
  "directors_remuneration",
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
  "fixed_assets",
  "other_debtors",
  "dividends",
];

const CREDIT_SECOND_ENTRY_HEADS: DoubleEntryHead[] = [
  "turnover",
  "cash_at_bank",
  "share_capital",
  "other_creditors",
  "other_debtors",
  "cost_of_sales",
  "admin_expenses",
];

function DoubleEntrySplitModal({
  open,
  title,
  primarySideLabel,
  secondSideLabel,
  totalPence,
  defaultHead,
  initialAllocations,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  primarySideLabel: string;
  secondSideLabel: "Dr" | "Cr";
  totalPence: number;
  defaultHead: DoubleEntryHead;
  initialAllocations?: DoubleEntryAllocation[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (allocations: DoubleEntryAllocation[]) => void;
}) {
  const [rows, setRows] = useState<SplitRow[]>(() => [
    {
      id: "r-1",
      head: defaultHead,
      amountStr: (totalPence / 100).toFixed(2),
    },
  ]);

  useEffect(() => {
    if (open) {
      if (initialAllocations && initialAllocations.length > 0) {
        setRows(
          initialAllocations.map((a, idx) => ({
            id: `r-${Date.now()}-${idx}`,
            head: a.head,
            amountStr: (a.amountPence / 100).toFixed(2),
          })),
        );
      } else {
        setRows([
          {
            id: `r-${Date.now()}`,
            head: defaultHead,
            amountStr: (totalPence / 100).toFixed(2),
          },
        ]);
      }
    }
  }, [open, totalPence, defaultHead, initialAllocations]);

  if (!open) return null;

  const allocatedPence = rows.reduce(
    (sum, r) => sum + Math.max(0, poundsInputToPence(r.amountStr)),
    0,
  );
  const remainingPence = totalPence - allocatedPence;
  const balanced = totalPence > 0 && remainingPence === 0;

  const headOptions =
    secondSideLabel === "Cr"
      ? CREDIT_SECOND_ENTRY_HEADS
      : DEBIT_SECOND_ENTRY_HEADS;

  function addSplitLine() {
    const rem = Math.max(0, remainingPence);
    const nextHead: DoubleEntryHead =
      secondSideLabel === "Cr"
        ? prevHeadForCredit(rows.length)
        : rows.length === 1
          ? "salaries"
          : "cost_of_sales";
    setRows((prev) => [
      ...prev,
      {
        id: `r-${Date.now()}-${prev.length}`,
        head: nextHead,
        amountStr: (rem / 100).toFixed(2),
      },
    ]);
  }

  function prevHeadForCredit(len: number): DoubleEntryHead {
    return len === 1 ? "cash_at_bank" : "other_creditors";
  }

  function handleConfirm() {
    if (!balanced) return;
    const allocations: DoubleEntryAllocation[] = rows
      .map((r) => ({
        head: r.head,
        amountPence: Math.max(0, poundsInputToPence(r.amountStr)),
      }))
      .filter((a) => a.amountPence > 0);
    if (allocations.length === 0) return;
    onConfirm(allocations);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Allocate double entry for ${title}`}
    >
      <div className="w-full max-w-xl rounded-2xl border border-line bg-white shadow-2xl">
        <div className="border-b border-line bg-sand/50 px-5 py-4">
          <h3 className="display text-xl text-ink">
            Double entry — {title}
          </h3>
          <p className="mt-1 text-xs text-ink-soft">
            {primarySideLabel} {gbp(totalPence)}. Allocate the{" "}
            {secondSideLabel === "Dr" ? "debit" : "credit"} side across one or
            more accounts heads before saving.
          </p>
        </div>

        <div className="space-y-3 p-5">
          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div
                key={row.id}
                className="flex items-center gap-2 rounded-lg border border-line bg-sand/20 p-2"
              >
                <span className="shrink-0 rounded bg-sea/10 px-2 py-1 text-xs font-bold text-sea">
                  {secondSideLabel}
                </span>
                <select
                  className="input flex-1 text-sm"
                  value={row.head}
                  onChange={(e) => {
                    const nextHead = e.target.value as DoubleEntryHead;
                    setRows((prev) =>
                      prev.map((r) =>
                        r.id === row.id ? { ...r, head: nextHead } : r,
                      ),
                    );
                  }}
                  aria-label={`Allocation head ${idx + 1}`}
                >
                  {headOptions.map((k) => (
                    <option key={k} value={k}>
                      {DOUBLE_ENTRY_HEAD_LABELS[k]}
                    </option>
                  ))}
                </select>
                <div className="relative w-36 shrink-0">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-soft">
                    £
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input figures w-full pl-6 text-right text-sm"
                    value={row.amountStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, amountStr: val } : r,
                        ),
                      );
                    }}
                    aria-label={`Allocation amount ${idx + 1}`}
                  />
                </div>
                {rows.length > 1 ? (
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-xs text-ink-soft hover:bg-sand hover:text-ink"
                    onClick={() =>
                      setRows((prev) => prev.filter((r) => r.id !== row.id))
                    }
                    title="Remove split line"
                  >
                    ✕
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary text-xs"
            onClick={addSplitLine}
          >
            + Add split line
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-sand/40 px-4 py-3 text-sm">
            <div>
              <span className="text-ink-soft">Allocated: </span>
              <span className="figures font-semibold text-ink">
                {gbp(allocatedPence)}
              </span>
              <span className="text-ink-soft"> / {gbp(totalPence)}</span>
            </div>
            <div
              className={`figures text-xs font-semibold ${
                balanced ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {balanced
                ? "Balanced ✓"
                : remainingPence > 0
                  ? `Remaining: ${gbp(remainingPence)}`
                  : `Over by ${gbp(-remainingPence)}`}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line bg-sand/30 px-5 py-3">
          <button
            type="button"
            className="btn btn-secondary text-sm"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary text-sm"
            disabled={pending || !balanced}
            onClick={handleConfirm}
          >
            {pending ? "Saving…" : "Confirm & save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function LoansPanel({
  clientId,
  ledger,
  bankLines,
  periodStart,
  periodEnd,
  pending,
  onSaved,
  onError,
  start,
}: {
  clientId: string;
  ledger: BankLedger;
  bankLines: TxLine[];
  periodStart: string;
  periodEnd: string;
  pending: boolean;
  onSaved: (l: BankLedger) => void;
  onError: (e: string | null) => void;
  start: (fn: () => Promise<void>) => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"director" | "bank" | "hp" | "other">(
    "director",
  );
  const [bf, setBf] = useState("0.00");
  const [interestPct, setInterestPct] = useState("");
  const [splitOpen, setSplitOpen] = useState(false);
  const [editingSplitLoanId, setEditingSplitLoanId] = useState<string | null>(
    null,
  );
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, string>>(
    {},
  );

  const editingSplitLoan = editingSplitLoanId
    ? ledger.loans.find((l) => l.id === editingSplitLoanId) ?? null
    : null;

  const bfPence = poundsInputToPence(bf);
  const parsedRate =
    interestPct.trim() !== "" && Number.isFinite(Number(interestPct))
      ? Math.max(0, Math.min(100, Number(interestPct)))
      : null;

  function saveLoanWithAllocations(allocations: DoubleEntryAllocation[]) {
    start(async () => {
      try {
        const next = await upsertBankLoan({
          clientId,
          name: name.trim(),
          kind,
          broughtForwardPence: bfPence,
          interestRatePercent: parsedRate,
          interestStartsNextYear: true,
          paymentsMadePence: 0,
          doubleEntryAllocations: allocations,
        });
        onSaved(next);
        setSplitOpen(false);
        setName("");
        setBf("0.00");
        setInterestPct("");
      } catch (err) {
        onError(messageFromUnknown(err, "Could not save loan"));
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        Loan accounts feed creditors on the accounts draft. Double entry is
        allocated across accounts heads before saving; optional interest % takes
        effect from next year when brought forward.
      </p>
      <form
        className="overflow-x-auto rounded-xl border border-line"
        onSubmit={(e) => {
          e.preventDefault();
          onError(null);
          if (!name.trim()) return;
          if (bfPence > 0) {
            setSplitOpen(true);
          } else {
            saveLoanWithAllocations([]);
          }
        }}
      >
        <table className="w-full min-w-[42rem] border-collapse text-sm">
          <thead className="bg-sand/50 text-left text-xs uppercase text-ink-soft">
            <tr>
              <th className="px-3 py-2 font-semibold">Loan account</th>
              <th className="px-3 py-2 font-semibold">Type</th>
              <th className="px-3 py-2 font-semibold text-right">Amount / BF £</th>
              <th className="px-3 py-2 font-semibold text-right">
                Interest % (from next yr)
              </th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-line bg-white">
              <td className="px-2 py-2">
                <input
                  className="input w-full"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Director’s loan / Bounce Back / HP"
                  required
                />
              </td>
              <td className="px-2 py-2">
                <select
                  className="input w-full"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                >
                  <option value="director">Director</option>
                  <option value="bank">Bank loan</option>
                  <option value="hp">Hire purchase</option>
                  <option value="other">Other</option>
                </select>
              </td>
              <td className="px-2 py-2">
                <input
                  className="input figures w-full text-right"
                  value={bf}
                  onChange={(e) => setBf(e.target.value)}
                />
              </td>
              <td className="px-2 py-2">
                <input
                  className="input figures w-full text-right"
                  value={interestPct}
                  onChange={(e) => setInterestPct(e.target.value)}
                  placeholder="e.g. 5"
                  inputMode="decimal"
                />
              </td>
              <td className="px-2 py-2">
                <button
                  type="submit"
                  className="btn btn-primary text-xs whitespace-nowrap"
                  disabled={pending || !name.trim()}
                >
                  Add
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </form>

      <DoubleEntrySplitModal
        open={splitOpen}
        title={name.trim() || "Loan account"}
        primarySideLabel="Cr Loan account"
        secondSideLabel="Dr"
        totalPence={bfPence}
        defaultHead="cash_at_bank"
        pending={pending}
        onCancel={() => setSplitOpen(false)}
        onConfirm={saveLoanWithAllocations}
      />

      <DoubleEntrySplitModal
        open={editingSplitLoan !== null}
        title={editingSplitLoan?.name || "Loan account"}
        primarySideLabel="Cr Loan account"
        secondSideLabel="Dr"
        totalPence={editingSplitLoan?.broughtForwardPence ?? 0}
        defaultHead="cash_at_bank"
        initialAllocations={editingSplitLoan?.doubleEntryAllocations}
        pending={pending}
        onCancel={() => setEditingSplitLoanId(null)}
        onConfirm={(allocations) => {
          if (!editingSplitLoan) return;
          start(async () => {
            try {
              const next = await upsertBankLoan({
                clientId,
                id: editingSplitLoan.id,
                name: editingSplitLoan.name,
                kind: editingSplitLoan.kind,
                broughtForwardPence: editingSplitLoan.broughtForwardPence,
                interestRatePercent: editingSplitLoan.interestRatePercent ?? null,
                interestStartsNextYear:
                  editingSplitLoan.interestStartsNextYear ?? true,
                paymentsMadePence: editingSplitLoan.paymentsMadePence ?? 0,
                doubleEntryAllocations: allocations,
              });
              onSaved(next);
              setEditingSplitLoanId(null);
            } catch (err) {
              onError(
                messageFromUnknown(err, "Could not update second entry"),
              );
            }
          });
        }}
      />

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead className="bg-sand/40 text-left text-xs uppercase text-ink-soft">
            <tr>
              <th className="px-3 py-2">Loan</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2 text-right">BF</th>
              <th className="px-3 py-2 text-right">Interest</th>
              <th className="px-3 py-2 text-right">Payments made £</th>
              <th className="px-3 py-2 text-right">Closing (c/f)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {ledger.loans.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-6 text-center text-ink-soft"
                >
                  No loan accounts yet. Bring forward prior year or add a row
                  above.
                </td>
              </tr>
            ) : (
              ledger.loans.map((loan) => {
                const interest = loanInterestForPeriodPence(loan);
                const closing = loanClosingPence(
                  loan,
                  bankLines,
                  periodStart,
                  periodEnd,
                );
                const currentRateStr =
                  rateDrafts[loan.id] ??
                  (loan.interestRatePercent != null
                    ? String(loan.interestRatePercent)
                    : "");
                const parsedDraftRate =
                  currentRateStr.trim() !== "" &&
                  Number.isFinite(Number(currentRateStr))
                    ? Math.max(0, Math.min(100, Number(currentRateStr)))
                    : null;
                const rateDirty =
                  rateDrafts[loan.id] !== undefined &&
                  parsedDraftRate !== (loan.interestRatePercent ?? null);

                const currentPaymentStr =
                  paymentDrafts[loan.id] ??
                  ((loan.paymentsMadePence ?? 0) / 100).toFixed(2);
                const paymentDirty =
                  paymentDrafts[loan.id] !== undefined &&
                  poundsInputToPence(paymentDrafts[loan.id]) !==
                    (loan.paymentsMadePence ?? 0);

                return (
                  <tr key={loan.id} className="border-t border-line">
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-ink">{loan.name}</p>
                        <div className="inline-flex items-center gap-1 rounded-full bg-sea/10 px-2 py-0.5 text-[11px] font-semibold text-sea">
                          <input
                            type="text"
                            inputMode="decimal"
                            className="w-10 bg-transparent text-right font-semibold text-sea outline-none focus:underline"
                            value={currentRateStr}
                            placeholder="0"
                            onChange={(e) =>
                              setRateDrafts((prev) => ({
                                ...prev,
                                [loan.id]: e.target.value,
                              }))
                            }
                            aria-label={`Interest rate % for ${loan.name}`}
                          />
                          <span>
                            % p.a.
                            {loan.interestStartsNextYear
                              ? " (from next yr)"
                              : ""}
                          </span>
                          {rateDirty ? (
                            <button
                              type="button"
                              className="ml-1 rounded bg-sea px-1.5 py-0.5 text-[10px] font-bold text-white"
                              disabled={pending}
                              onClick={() => {
                                start(async () => {
                                  try {
                                    const next = await upsertBankLoan({
                                      clientId,
                                      id: loan.id,
                                      name: loan.name,
                                      kind: loan.kind,
                                      broughtForwardPence:
                                        loan.broughtForwardPence,
                                      interestRatePercent: parsedDraftRate,
                                      interestStartsNextYear:
                                        loan.interestStartsNextYear ?? true,
                                      paymentsMadePence:
                                        loan.paymentsMadePence ?? 0,
                                      doubleEntryAllocations:
                                        loan.doubleEntryAllocations,
                                    });
                                    onSaved(next);
                                    setRateDrafts((prev) => {
                                      const copy = { ...prev };
                                      delete copy[loan.id];
                                      return copy;
                                    });
                                  } catch (err) {
                                    onError(
                                      messageFromUnknown(
                                        err,
                                        "Could not update interest rate",
                                      ),
                                    );
                                  }
                                });
                              }}
                            >
                              Save
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        {loan.notes ? (
                          <p className="text-xs text-ink-soft">{loan.notes}</p>
                        ) : null}
                        {loan.broughtForwardPence > 0 ? (
                          <button
                            type="button"
                            className="text-xs font-semibold text-sea hover:underline"
                            disabled={pending}
                            onClick={() => setEditingSplitLoanId(loan.id)}
                          >
                            Edit 2nd entry
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 capitalize text-ink-soft">
                      {loan.kind}
                    </td>
                    <td className="figures px-3 py-2 text-right">
                      {gbp(loan.broughtForwardPence)}
                    </td>
                    <td className="figures px-3 py-2 text-right text-ink-soft">
                      {interest > 0
                        ? gbp(interest)
                        : loan.interestRatePercent &&
                            loan.interestStartsNextYear
                          ? "Next yr"
                          : gbp(0)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          className="input figures w-24 text-right text-xs"
                          value={currentPaymentStr}
                          onChange={(e) =>
                            setPaymentDrafts((prev) => ({
                              ...prev,
                              [loan.id]: e.target.value,
                            }))
                          }
                          aria-label={`Payments made towards ${loan.name}`}
                        />
                        {paymentDirty ? (
                          <button
                            type="button"
                            className="btn btn-primary px-2 py-1 text-xs"
                            disabled={pending}
                            onClick={() => {
                              const paidPence = Math.max(
                                0,
                                poundsInputToPence(currentPaymentStr),
                              );
                              start(async () => {
                                try {
                                  const next = await upsertBankLoan({
                                    clientId,
                                    id: loan.id,
                                    name: loan.name,
                                    kind: loan.kind,
                                    broughtForwardPence:
                                      loan.broughtForwardPence,
                                    interestRatePercent:
                                      loan.interestRatePercent ?? null,
                                    interestStartsNextYear:
                                      loan.interestStartsNextYear ?? false,
                                    paymentsMadePence: paidPence,
                                    doubleEntryAllocations:
                                      loan.doubleEntryAllocations,
                                  });
                                  onSaved(next);
                                  setPaymentDrafts((prev) => {
                                    const copy = { ...prev };
                                    delete copy[loan.id];
                                    return copy;
                                  });
                                } catch (err) {
                                  onError(
                                    messageFromUnknown(
                                      err,
                                      "Could not save payment",
                                    ),
                                  );
                                }
                              });
                            }}
                          >
                            Save
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="figures px-3 py-2 text-right font-semibold">
                      {gbp(closing)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            try {
                              const next = await deleteBankLoan(
                                clientId,
                                loan.id,
                              );
                              onSaved(next);
                            } catch (err) {
                              onError(
                                messageFromUnknown(err, "Delete failed"),
                              );
                            }
                          })
                        }
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AssetsPanel({
  clientId,
  ledger,
  periodStart,
  periodEnd,
  pending,
  onSaved,
  onError,
  start,
}: {
  clientId: string;
  ledger: BankLedger;
  periodStart: string;
  periodEnd: string;
  pending: boolean;
  onSaved: (l: BankLedger) => void;
  onError: (e: string | null) => void;
  start: (fn: () => Promise<void>) => void;
}) {
  const [name, setName] = useState("");
  const [klass, setKlass] = useState<"vehicle" | "plant" | "fixtures" | "other">(
    "vehicle",
  );
  const [acquiredOn, setAcquiredOn] = useState(periodStart);
  const [cost, setCost] = useState("0.00");
  const [nbv, setNbv] = useState("0.00");
  const [rate, setRate] = useState("25");
  const [method, setMethod] = useState<DepMethod>("reducing_balance");
  const [secondEntry, setSecondEntry] = useState("Cr Bank / Cr Creditor");

  // Keep Assets & capital allowances depreciation rule synced with Note 1 policy
  useEffect(() => {
    const sync = () => {
      const p = loadDepPolicy(clientId)[ledgerAssetClassToNote1Key(klass)];
      setMethod(p.method);
      setRate(String(p.ratePercent));
    };
    sync();
    window.addEventListener(DEP_POLICY_EVENT, sync);
    return () => window.removeEventListener(DEP_POLICY_EVENT, sync);
  }, [clientId, klass]);

  function updateSharedPolicy(nextMethod: DepMethod, nextRate: number) {
    const current = loadDepPolicy(clientId);
    const key = ledgerAssetClassToNote1Key(klass);
    saveDepPolicy(clientId, {
      ...current,
      [key]: { method: nextMethod, ratePercent: nextRate },
    });
  }

  const ca = ledger.capitalAllowances;
  const [aia, setAia] = useState(
    ((ca?.aiaClaimPence ?? 0) / 100).toFixed(2),
  );
  const [mainWda, setMainWda] = useState(
    ((ca?.mainPoolWdaPence ?? 0) / 100).toFixed(2),
  );
  const [specialWda, setSpecialWda] = useState(
    ((ca?.specialRateWdaPence ?? 0) / 100).toFixed(2),
  );
  const [otherCa, setOtherCa] = useState(
    ((ca?.otherAllowancesPence ?? 0) / 100).toFixed(2),
  );
  const [mainRateFyaTrading, setMainRateFyaTrading] = useState(
    ((ca?.mainRateFyaTradingPence ?? 0) / 100).toFixed(2),
  );
  const [mainRateFyaNonTrading, setMainRateFyaNonTrading] = useState(
    ((ca?.mainRateFyaNonTradingPence ?? 0) / 100).toFixed(2),
  );
  const fyaRateHint = mainRateFirstYearAllowancePercent(periodEnd);
  const totalDep = ledger.assets.reduce(
    (s, a) => s + depreciationChargePence(a, periodStart, periodEnd),
    0,
  );
  const totalCa =
    poundsInputToPence(aia) +
    poundsInputToPence(mainWda) +
    poundsInputToPence(specialWda) +
    poundsInputToPence(otherCa) +
    poundsInputToPence(mainRateFyaTrading) +
    poundsInputToPence(mainRateFyaNonTrading);

  return (
    <div id="year-end-assets" className="space-y-6">
      <div>
        <h3 className="font-semibold text-ink">Tangible assets &amp; depreciation</h3>
        <p className="mt-1 text-sm text-ink-soft">
          Accubee: tangible assets feed Fixed assets (Note 1) on the accounts
          draft. Depreciation rolls into Note 8 / live P&amp;L. Second entry is
          required.
        </p>
      </div>
      <form
        className="grid gap-3 rounded-xl border border-line bg-sand/20 p-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          onError(null);
          if (!secondEntry.trim()) {
            onError("Accubee: enter the second entry for this asset.");
            return;
          }
          start(async () => {
            try {
              const costPence = poundsInputToPence(cost);
              const bf = poundsInputToPence(nbv) || costPence;
              const next = await upsertBankAsset({
                clientId,
                name,
                class: klass,
                acquiredOn,
                costPence,
                broughtForwardNbvPence: bf,
                method,
                ratePercent: Number(rate) || 0,
                secondEntry: secondEntry.trim(),
              });
              onSaved(next);
              setName("");
              setCost("0.00");
              setNbv("0.00");
              setSecondEntry("Cr Bank / Cr Creditor");
            } catch (err) {
              onError(messageFromUnknown(err, "Could not save asset"));
            }
          });
        }}
      >
        <label className="label text-xs sm:col-span-2">
          Asset / vehicle
          <input
            className="input mt-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ford Transit / Laptop / Fixtures"
            required
          />
        </label>
        <label className="label text-xs">
          Class
          <select
            className="input mt-1"
            value={klass}
            onChange={(e) => setKlass(e.target.value as typeof klass)}
          >
            <option value="vehicle">Vehicle</option>
            <option value="plant">Plant &amp; machinery</option>
            <option value="fixtures">Fixtures &amp; fittings</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="label text-xs">
          Acquired
          <UkDateField className="input mt-1" value={acquiredOn} onChange={(iso) => setAcquiredOn(iso)}
            required
          />
        </label>
        <label className="label text-xs">
          Cost £
          <input
            className="input mt-1 figures"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </label>
        <label className="label text-xs">
          NBV brought forward £
          <input
            className="input mt-1 figures"
            value={nbv}
            onChange={(e) => setNbv(e.target.value)}
            placeholder="Same as cost if new"
          />
        </label>
        <label className="label text-xs">
          Method
          <select
            className="input mt-1"
            value={method}
            onChange={(e) => {
              const nextM = e.target.value as DepMethod;
              const nextR = nextM === "none" ? 0 : Number(rate) || 20;
              setMethod(nextM);
              setRate(String(nextR));
              updateSharedPolicy(nextM, nextR);
            }}
          >
            {(Object.keys(DEP_METHOD_LABELS) as DepMethod[]).map((m) => (
              <option key={m} value={m}>
                {DEP_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="label text-xs">
          Rate %
          <input
            className="input mt-1 figures"
            value={rate}
            disabled={method === "none"}
            onChange={(e) => {
              setRate(e.target.value);
              const n = Math.max(0, Math.min(100, Number(e.target.value) || 0));
              updateSharedPolicy(method, n);
            }}
          />
        </label>
        <label className="label text-xs sm:col-span-3">
          2nd entry (double-entry)
          <input
            className="input mt-1"
            value={secondEntry}
            onChange={(e) => setSecondEntry(e.target.value)}
            required
            placeholder="Cr Bank / Cr Creditor / Cr HP"
          />
        </label>
        <button
          type="submit"
          className="btn btn-primary text-sm sm:col-span-3 sm:justify-self-start"
          disabled={pending || !name.trim()}
        >
          Add asset
        </button>
      </form>

      <ul className="divide-y divide-line rounded-xl border border-line">
        {ledger.assets.length === 0 ? (
          <li className="px-4 py-6 text-sm text-ink-soft">
            No assets yet. Add vehicles or equipment to charge depreciation into
            the live P&amp;L.
          </li>
        ) : (
          ledger.assets.map((asset) => {
            const charge = depreciationChargePence(
              asset,
              periodStart,
              periodEnd,
            );
            const closing = assetClosingNbvPence(
              asset,
              periodStart,
              periodEnd,
            );
            return (
              <li
                key={asset.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-semibold text-ink">{asset.name}</p>
                  <p className="text-xs capitalize text-ink-soft">
                    {asset.class} · {asset.ratePercent}%{" "}
                    {asset.method === "straight_line"
                      ? "straight line"
                      : "reducing"}
                  </p>
                </div>
                <div className="figures text-right text-xs">
                  <p>Cost {gbp(asset.costPence)}</p>
                  <p>BF NBV {gbp(asset.broughtForwardNbvPence)}</p>
                  <p className="font-semibold text-ink">
                    Depn {gbp(charge)} → NBV {gbp(closing)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      try {
                        const next = await deleteBankAsset(clientId, asset.id);
                        onSaved(next);
                      } catch (err) {
                        onError(messageFromUnknown(err, "Delete failed"));
                      }
                    })
                  }
                >
                  Remove
                </button>
              </li>
            );
          })
        )}
      </ul>

      <div className="rounded-xl border border-line bg-white p-4">
        <h3 className="font-semibold text-ink">
          Capital allowances (corporation tax)
        </h3>
        <p className="mt-1 text-sm text-ink-soft">
          Depreciation {gbp(totalDep)}. Main-rate FYA by spend date
          {fyaRateHint > 0 ? ` (${fyaRateHint}% at period end)` : ""}.
        </p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            onError(null);
            start(async () => {
              try {
                const next = await setCapitalAllowances({
                  clientId,
                  aiaClaimPence: poundsInputToPence(aia),
                  mainPoolWdaPence: poundsInputToPence(mainWda),
                  specialRateWdaPence: poundsInputToPence(specialWda),
                  otherAllowancesPence: poundsInputToPence(otherCa),
                  mainRateFyaTradingPence:
                    poundsInputToPence(mainRateFyaTrading),
                  mainRateFyaNonTradingPence:
                    poundsInputToPence(mainRateFyaNonTrading),
                });
                onSaved(next);
              } catch (err) {
                onError(
                  messageFromUnknown(err, "Could not save capital allowances"),
                );
              }
            });
          }}
        >
          <label className="label text-xs">
            AIA claim £
            <input
              className="input mt-1 figures"
              value={aia}
              onChange={(e) => setAia(e.target.value)}
            />
          </label>
          <label className="label text-xs">
            Main pool WDA £
            <input
              className="input mt-1 figures"
              value={mainWda}
              onChange={(e) => setMainWda(e.target.value)}
            />
          </label>
          <label className="label text-xs">
            Special rate WDA £
            <input
              className="input mt-1 figures"
              value={specialWda}
              onChange={(e) => setSpecialWda(e.target.value)}
            />
          </label>
          <label className="label text-xs">
            Main-rate FYA (trading) £
            <input
              className="input mt-1 figures"
              value={mainRateFyaTrading}
              onChange={(e) => setMainRateFyaTrading(e.target.value)}
            />
          </label>
          <label className="label text-xs">
            Main-rate FYA (other) £
            <input
              className="input mt-1 figures"
              value={mainRateFyaNonTrading}
              onChange={(e) => setMainRateFyaNonTrading(e.target.value)}
            />
          </label>
          <label className="label text-xs">
            Other allowances £
            <input
              className="input mt-1 figures"
              value={otherCa}
              onChange={(e) => setOtherCa(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
            <p className="text-sm font-semibold text-ink">
              Total CA claim {gbp(totalCa)}
            </p>
            <button
              type="submit"
              className="btn btn-primary text-sm"
              disabled={pending}
            >
              Save capital allowances
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PropertiesPanel({
  clientId,
  ledger,
  bankLines,
  periodStart,
  periodEnd,
  pending,
  onSaved,
  onError,
  start,
}: {
  clientId: string;
  ledger: BankLedger;
  bankLines: TxLine[];
  periodStart: string;
  periodEnd: string;
  pending: boolean;
  onSaved: (l: BankLedger) => void;
  onError: (e: string | null) => void;
  start: (fn: () => Promise<void>) => void;
}) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [cost, setCost] = useState("0.00");
  const [lender, setLender] = useState("");
  const [mortgageBf, setMortgageBf] = useState("0.00");
  const [interestRate, setInterestRate] = useState("");
  const [interestDue, setInterestDue] = useState("0.00");
  const [interestPaid, setInterestPaid] = useState("");
  const [secondEntry, setSecondEntry] = useState("Cr Bank / mortgage liability");
  const [clubMsg, setClubMsg] = useState<string | null>(null);

  function syncDueFromRate(bfRaw: string, rateRaw: string) {
    const bf = poundsInputToPence(bfRaw);
    const rate = Number(rateRaw);
    if (!Number.isFinite(rate) || rate <= 0) return;
    const due = mortgageInterestDueFromRatePence(bf, rate);
    setInterestDue((due / 100).toFixed(2));
  }

  return (
    <div className="space-y-5">
      <form
        className="space-y-5 rounded-xl border border-line bg-white p-5"
        onSubmit={(e) => {
          e.preventDefault();
          onError(null);
          setClubMsg(null);
          if (!secondEntry.trim()) {
            onError("Enter the second entry (e.g. Cr Bank, Cr Creditor).");
            return;
          }
          start(async () => {
            try {
              const rateNum = interestRate.trim()
                ? Number(interestRate)
                : null;
              const bfPence = poundsInputToPence(mortgageBf);
              const dueFromRate = mortgageInterestDueFromRatePence(
                bfPence,
                rateNum,
              );
              const duePence =
                dueFromRate > 0
                  ? dueFromRate
                  : poundsInputToPence(interestDue);
              const mortgages = lender.trim()
                ? [
                    {
                      lender: lender.trim(),
                      broughtForwardPence: bfPence,
                      interestRatePercent:
                        rateNum != null && Number.isFinite(rateNum)
                          ? rateNum
                          : null,
                      interestDuePence: duePence,
                      interestPaidPence: interestPaid.trim()
                        ? poundsInputToPence(interestPaid)
                        : null,
                      interestPaidCategory: "finance",
                    },
                  ]
                : [];
              const next = await upsertBankProperty({
                clientId,
                name,
                address,
                costPence: poundsInputToPence(cost),
                secondEntry: secondEntry.trim(),
                mortgages,
              });
              onSaved(next);

              if (duePence > 0) {
                const { findInterestLikePayments } = await import(
                  "@/server/bank/interest-payment-club"
                );
                const { updateBankCategoriesBulk } = await import(
                  "@/server/actions/bank"
                );
                const hits = findInterestLikePayments(bankLines, {
                  periodInterestPence: duePence,
                  periodStart,
                  periodEnd,
                });
                const ids = hits
                  .filter((h) => {
                    const line = bankLines.find((b) => b.id === h.id);
                    return line && line.category !== "finance";
                  })
                  .map((h) => h.id);
                if (ids.length) {
                  await updateBankCategoriesBulk(ids, "finance");
                  setClubMsg(
                    `Grouped ${ids.length} payment${ids.length === 1 ? "" : "s"} into Finance (interest).`,
                  );
                }
              }

              setName("");
              setAddress("");
              setCost("0.00");
              setLender("");
              setMortgageBf("0.00");
              setInterestRate("");
              setInterestDue("0.00");
              setInterestPaid("");
              setSecondEntry("Cr Bank / mortgage liability");
            } catch (err) {
              onError(messageFromUnknown(err, "Could not save property"));
            }
          });
        }}
      >
        {/* Property details */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            Property details
          </h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="label text-xs sm:col-span-2">
              Property name
              <input
                className="input mt-1 w-full text-sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. 14 High Street (Freehold)"
                required
              />
            </label>
            <label className="label text-xs">
              Cost £
              <input
                className="input figures mt-1 w-full text-right text-sm"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                inputMode="decimal"
              />
            </label>
          </div>

          <details className="rounded-lg border border-line bg-sand/20 px-3.5 py-2.5">
            <summary className="cursor-pointer select-none text-xs font-semibold text-ink-soft hover:text-ink">
              Address (optional)
            </summary>
            <div className="mt-3">
              <AddressFields
                value={address}
                onChange={setAddress}
                required={false}
              />
            </div>
          </details>
        </div>

        {/* Mortgage & double entry */}
        <div className="space-y-3 border-t border-line pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            Mortgage &amp; double entry
          </h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="label text-xs">
              Lender (optional)
              <input
                className="input mt-1 w-full text-sm"
                value={lender}
                onChange={(e) => setLender(e.target.value)}
                placeholder="e.g. Barclays"
              />
            </label>
            <label className="label text-xs">
              Mortgage BF £
              <input
                className="input figures mt-1 w-full text-right text-sm"
                value={mortgageBf}
                onChange={(e) => {
                  setMortgageBf(e.target.value);
                  syncDueFromRate(e.target.value, interestRate);
                }}
                inputMode="decimal"
              />
            </label>
            <label className="label text-xs">
              Interest %
              <input
                className="input figures mt-1 w-full text-right text-sm"
                value={interestRate}
                onChange={(e) => {
                  setInterestRate(e.target.value);
                  syncDueFromRate(mortgageBf, e.target.value);
                }}
                placeholder="e.g. 4.5"
                inputMode="decimal"
              />
            </label>
            <label className="label text-xs">
              Interest due £
              <input
                className="input figures mt-1 w-full text-right text-sm"
                value={interestDue}
                onChange={(e) => setInterestDue(e.target.value)}
                title="Auto from % × BF; override if needed"
                inputMode="decimal"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="label text-xs">
              2nd entry
              <input
                className="input mt-1 w-full text-sm"
                value={secondEntry}
                onChange={(e) => setSecondEntry(e.target.value)}
                required
                placeholder="Cr Bank / mortgage liability"
              />
            </label>
            <label className="label text-xs">
              Interest paid from bank (optional override)
              <input
                className="input figures mt-1 w-full text-right text-sm"
                value={interestPaid}
                onChange={(e) => setInterestPaid(e.target.value)}
                placeholder="Leave blank to use bank Finance"
                inputMode="decimal"
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end border-t border-line pt-4">
          <button
            type="submit"
            className="btn btn-primary text-sm"
            disabled={pending || !name.trim()}
          >
            {pending ? "Saving…" : "Add property"}
          </button>
        </div>
      </form>
      {clubMsg ? <p className="text-sm text-ok">{clubMsg}</p> : null}

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[48rem] border-collapse text-sm">
          <thead className="bg-sand/40 text-left text-xs uppercase text-ink-soft">
            <tr>
              <th className="px-3 py-2">Property</th>
              <th className="px-3 py-2 text-right">Cost</th>
              <th className="px-3 py-2">Lender</th>
              <th className="px-3 py-2 text-right">BF</th>
              <th className="px-3 py-2 text-right">Rate %</th>
              <th className="px-3 py-2 text-right">Interest due</th>
              <th className="px-3 py-2 text-right">Paid (bank)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {ledger.properties.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-6 text-center text-ink-soft"
                >
                  No properties yet. Add a row above — figures enrich the
                  accounts draft immediately.
                </td>
              </tr>
            ) : (
              ledger.properties.map((prop) => {
                const m = prop.mortgages[0];
                const paid = m
                  ? mortgageInterestPaidPence(
                      m,
                      bankLines,
                      periodStart,
                      periodEnd,
                    )
                  : 0;
                return (
                  <tr key={prop.id} className="border-t border-line">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-ink">{prop.name}</p>
                      {prop.address ? (
                        <p className="text-xs text-ink-soft">
                          {addressPartsDisplay(prop.address)}
                        </p>
                      ) : (
                        <p className="text-xs text-ink-soft">No address</p>
                      )}
                      {prop.notes ? (
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {prop.notes}
                        </p>
                      ) : null}
                    </td>
                    <td className="figures px-3 py-2 text-right">
                      {gbp(prop.costPence)}
                    </td>
                    <td className="px-3 py-2">{m?.lender ?? "—"}</td>
                    <td className="figures px-3 py-2 text-right">
                      {m ? gbp(m.broughtForwardPence) : "—"}
                    </td>
                    <td className="figures px-3 py-2 text-right">
                      {m?.interestRatePercent != null
                        ? `${m.interestRatePercent}`
                        : "—"}
                    </td>
                    <td className="figures px-3 py-2 text-right">
                      {m ? gbp(m.interestDuePence) : "—"}
                    </td>
                    <td className="figures px-3 py-2 text-right">
                      {m ? gbp(paid) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            try {
                              const next = await deleteBankProperty(
                                clientId,
                                prop.id,
                              );
                              onSaved(next);
                            } catch (err) {
                              onError(
                                messageFromUnknown(err, "Delete failed"),
                              );
                            }
                          })
                        }
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PartiesPanel({
  clientId,
  ledger,
  bankLines,
  periodStart,
  periodEnd,
  pending,
  onSaved,
  onError,
  start,
}: {
  clientId: string;
  ledger: BankLedger;
  bankLines: TxLine[];
  periodStart: string;
  periodEnd: string;
  pending: boolean;
  onSaved: (l: BankLedger) => void;
  onError: (e: string | null) => void;
  start: (fn: () => Promise<void>) => void;
}) {
  const [dName, setDName] = useState("");
  const [dBucket, setDBucket] = useState<DebtorBucket>("trade");
  const [dBf, setDBf] = useState("0.00");
  const [dInv, setDInv] = useState("0.00");
  const [dClose, setDClose] = useState("");
  const [dSplitOpen, setDSplitOpen] = useState(false);
  const [editingDebtorId, setEditingDebtorId] = useState<string | null>(null);

  const [cName, setCName] = useState("");
  const [cBucket, setCBucket] = useState<CreditorBucket>("other");
  const [cBf, setCBf] = useState("0.00");
  const [cBills, setCBills] = useState("0.00");
  const [cClose, setCClose] = useState("");
  const [cSplitOpen, setCSplitOpen] = useState(false);
  const [editingCreditorId, setEditingCreditorId] = useState<string | null>(
    null,
  );

  const editingDebtor = editingDebtorId
    ? ledger.debtors.find((d) => d.id === editingDebtorId) ?? null
    : null;
  const editingCreditor = editingCreditorId
    ? ledger.creditors.find((c) => c.id === editingCreditorId) ?? null
    : null;

  const debtorTotalPence = dClose.trim()
    ? Math.max(0, poundsInputToPence(dClose))
    : Math.max(0, poundsInputToPence(dBf) + poundsInputToPence(dInv));

  const creditorTotalPence = cClose.trim()
    ? Math.max(0, poundsInputToPence(cClose))
    : Math.max(0, poundsInputToPence(cBf) + poundsInputToPence(cBills));

  function saveDebtorWithAllocations(allocations: DoubleEntryAllocation[]) {
    start(async () => {
      try {
        const next = await upsertBankDebtor({
          clientId,
          name: dName.trim(),
          bucket: dBucket,
          broughtForwardPence: poundsInputToPence(dBf),
          invoicesPence: poundsInputToPence(dInv),
          closingOverridePence: dClose.trim()
            ? poundsInputToPence(dClose)
            : null,
          doubleEntryAllocations: allocations,
        });
        onSaved(next);
        setDSplitOpen(false);
        setDName("");
        setDBf("0.00");
        setDInv("0.00");
        setDClose("");
      } catch (err) {
        onError(messageFromUnknown(err, "Could not save debtor"));
      }
    });
  }

  function saveCreditorWithAllocations(allocations: DoubleEntryAllocation[]) {
    start(async () => {
      try {
        const next = await upsertBankCreditor({
          clientId,
          name: cName.trim(),
          bucket: cBucket,
          broughtForwardPence: poundsInputToPence(cBf),
          billsPence: poundsInputToPence(cBills),
          closingOverridePence: cClose.trim()
            ? poundsInputToPence(cClose)
            : null,
          doubleEntryAllocations: allocations,
        });
        onSaved(next);
        setCSplitOpen(false);
        setCName("");
        setCBf("0.00");
        setCBills("0.00");
        setCClose("");
      } catch (err) {
        onError(messageFromUnknown(err, "Could not save creditor"));
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h4 className="font-semibold text-ink">Debtors</h4>
          <form
            className="grid gap-2 rounded-xl border border-line bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              onError(null);
              if (!dName.trim()) return;
              if (debtorTotalPence > 0) {
                setDSplitOpen(true);
              } else {
                saveDebtorWithAllocations([]);
              }
            }}
          >
            <label className="label text-xs">
              Name
              <input
                className="input mt-1"
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                required
              />
            </label>
            <label className="label text-xs">
              Note 2 bucket
              <select
                className="input mt-1"
                value={dBucket}
                onChange={(e) => setDBucket(e.target.value as DebtorBucket)}
              >
                {(Object.keys(DEBTOR_BUCKET_LABELS) as DebtorBucket[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {DEBTOR_BUCKET_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="label text-xs">
                B/fwd £
                <input
                  className="input mt-1 figures"
                  value={dBf}
                  onChange={(e) => setDBf(e.target.value)}
                />
              </label>
              <label className="label text-xs">
                Invoices £
                <input
                  className="input mt-1 figures"
                  value={dInv}
                  onChange={(e) => setDInv(e.target.value)}
                />
              </label>
              <label className="label text-xs">
                Closing override £
                <input
                  className="input mt-1 figures"
                  value={dClose}
                  onChange={(e) => setDClose(e.target.value)}
                  placeholder="auto"
                />
              </label>
            </div>
            <button
              type="submit"
              className="btn btn-primary text-sm"
              disabled={pending || !dName.trim()}
            >
              Add debtor
            </button>
          </form>

          <DoubleEntrySplitModal
            open={dSplitOpen}
            title={dName.trim() || "Debtor"}
            primarySideLabel={`Dr ${DEBTOR_BUCKET_LABELS[dBucket]}`}
            secondSideLabel="Cr"
            totalPence={debtorTotalPence}
            defaultHead="turnover"
            pending={pending}
            onCancel={() => setDSplitOpen(false)}
            onConfirm={saveDebtorWithAllocations}
          />
          <DoubleEntrySplitModal
            open={editingDebtor !== null}
            title={editingDebtor?.name || "Debtor"}
            primarySideLabel={
              editingDebtor
                ? `Dr ${DEBTOR_BUCKET_LABELS[editingDebtor.bucket]}`
                : "Dr Debtor"
            }
            secondSideLabel="Cr"
            totalPence={
              editingDebtor
                ? debtorClosingPence(
                    editingDebtor,
                    bankLines,
                    periodStart,
                    periodEnd,
                  )
                : 0
            }
            defaultHead="turnover"
            initialAllocations={editingDebtor?.doubleEntryAllocations}
            pending={pending}
            onCancel={() => setEditingDebtorId(null)}
            onConfirm={(allocations) => {
              if (!editingDebtor) return;
              start(async () => {
                try {
                  const next = await upsertBankDebtor({
                    clientId,
                    id: editingDebtor.id,
                    name: editingDebtor.name,
                    bucket: editingDebtor.bucket,
                    broughtForwardPence: editingDebtor.broughtForwardPence,
                    invoicesPence: editingDebtor.invoicesPence,
                    receiptsPence: editingDebtor.receiptsPence ?? null,
                    bankCategory: editingDebtor.bankCategory ?? null,
                    closingOverridePence:
                      editingDebtor.closingOverridePence ?? null,
                    doubleEntryAllocations: allocations,
                  });
                  onSaved(next);
                  setEditingDebtorId(null);
                } catch (err) {
                  onError(
                    messageFromUnknown(err, "Could not update second entry"),
                  );
                }
              });
            }}
          />
          <ul className="divide-y divide-line rounded-xl border border-line">
            {ledger.debtors.length === 0 ? (
              <li className="px-3 py-4 text-sm text-ink-soft">
                No debtor accounts yet.
              </li>
            ) : (
              ledger.debtors.map((d) => {
                const closing = debtorClosingPence(
                  d,
                  bankLines,
                  periodStart,
                  periodEnd,
                );
                return (
                  <li
                    key={d.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{d.name}</p>
                      <p className="text-xs text-ink-soft">
                        {DEBTOR_BUCKET_LABELS[d.bucket]}
                      </p>
                      {d.notes ? (
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {d.notes}
                        </p>
                      ) : null}
                      {closing > 0 ? (
                        <button
                          type="button"
                          className="mt-0.5 text-xs font-semibold text-sea hover:underline"
                          disabled={pending}
                          onClick={() => setEditingDebtorId(d.id)}
                        >
                          Edit 2nd entry
                        </button>
                      ) : null}
                    </div>
                    <div className="figures text-right">
                      <p className="font-semibold">{gbp(closing)}</p>
                      <button
                        type="button"
                        className="text-xs text-ink-soft underline"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            try {
                              onSaved(await deleteBankDebtor(clientId, d.id));
                            } catch (err) {
                              onError(
                                messageFromUnknown(err, "Delete failed"),
                              );
                            }
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        <div className="space-y-3">
          <h4 className="font-semibold text-ink">Creditors</h4>
          <form
            className="grid gap-2 rounded-xl border border-line bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              onError(null);
              if (!cName.trim()) return;
              if (creditorTotalPence > 0) {
                setCSplitOpen(true);
              } else {
                saveCreditorWithAllocations([]);
              }
            }}
          >
            <label className="label text-xs">
              Name
              <input
                className="input mt-1"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                required
              />
            </label>
            <label className="label text-xs">
              Note 2 / 3 bucket
              <select
                className="input mt-1"
                value={cBucket}
                onChange={(e) => setCBucket(e.target.value as CreditorBucket)}
              >
                {(Object.keys(CREDITOR_BUCKET_LABELS) as CreditorBucket[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {CREDITOR_BUCKET_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="label text-xs">
                B/fwd £
                <input
                  className="input mt-1 figures"
                  value={cBf}
                  onChange={(e) => setCBf(e.target.value)}
                />
              </label>
              <label className="label text-xs">
                Bills £
                <input
                  className="input mt-1 figures"
                  value={cBills}
                  onChange={(e) => setCBills(e.target.value)}
                />
              </label>
              <label className="label text-xs">
                Closing override £
                <input
                  className="input mt-1 figures"
                  value={cClose}
                  onChange={(e) => setCClose(e.target.value)}
                  placeholder="auto"
                />
              </label>
            </div>
            <button
              type="submit"
              className="btn btn-primary text-sm"
              disabled={pending || !cName.trim()}
            >
              Add creditor
            </button>
          </form>

          <DoubleEntrySplitModal
            open={cSplitOpen}
            title={cName.trim() || "Creditor"}
            primarySideLabel={`Cr ${CREDITOR_BUCKET_LABELS[cBucket]}`}
            secondSideLabel="Dr"
            totalPence={creditorTotalPence}
            defaultHead="admin_expenses"
            pending={pending}
            onCancel={() => setCSplitOpen(false)}
            onConfirm={saveCreditorWithAllocations}
          />
          <DoubleEntrySplitModal
            open={editingCreditor !== null}
            title={editingCreditor?.name || "Creditor"}
            primarySideLabel={
              editingCreditor
                ? `Cr ${CREDITOR_BUCKET_LABELS[editingCreditor.bucket]}`
                : "Cr Creditor"
            }
            secondSideLabel="Dr"
            totalPence={
              editingCreditor
                ? creditorClosingPence(
                    editingCreditor,
                    bankLines,
                    periodStart,
                    periodEnd,
                  )
                : 0
            }
            defaultHead="admin_expenses"
            initialAllocations={editingCreditor?.doubleEntryAllocations}
            pending={pending}
            onCancel={() => setEditingCreditorId(null)}
            onConfirm={(allocations) => {
              if (!editingCreditor) return;
              start(async () => {
                try {
                  const next = await upsertBankCreditor({
                    clientId,
                    id: editingCreditor.id,
                    name: editingCreditor.name,
                    bucket: editingCreditor.bucket,
                    broughtForwardPence: editingCreditor.broughtForwardPence,
                    billsPence: editingCreditor.billsPence,
                    paymentsPence: editingCreditor.paymentsPence ?? null,
                    bankCategory: editingCreditor.bankCategory ?? null,
                    closingOverridePence:
                      editingCreditor.closingOverridePence ?? null,
                    doubleEntryAllocations: allocations,
                  });
                  onSaved(next);
                  setEditingCreditorId(null);
                } catch (err) {
                  onError(
                    messageFromUnknown(err, "Could not update second entry"),
                  );
                }
              });
            }}
          />
          <ul className="divide-y divide-line rounded-xl border border-line">
            {ledger.creditors.length === 0 ? (
              <li className="px-3 py-4 text-sm text-ink-soft">
                No creditor accounts yet. Corporation tax from the P&amp;L is
                included automatically if you do not add a CT creditor.
              </li>
            ) : (
              ledger.creditors.map((c) => {
                const closing = creditorClosingPence(
                  c,
                  bankLines,
                  periodStart,
                  periodEnd,
                );
                return (
                  <li
                    key={c.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{c.name}</p>
                      <p className="text-xs text-ink-soft">
                        {CREDITOR_BUCKET_LABELS[c.bucket]}
                      </p>
                      {c.notes ? (
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {c.notes}
                        </p>
                      ) : null}
                      {closing > 0 ? (
                        <button
                          type="button"
                          className="mt-0.5 text-xs font-semibold text-sea hover:underline"
                          disabled={pending}
                          onClick={() => setEditingCreditorId(c.id)}
                        >
                          Edit 2nd entry
                        </button>
                      ) : null}
                    </div>
                    <div className="figures text-right">
                      <p className="font-semibold">{gbp(closing)}</p>
                      <button
                        type="button"
                        className="text-xs text-ink-soft underline"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            try {
                              onSaved(
                                await deleteBankCreditor(clientId, c.id),
                              );
                            } catch (err) {
                              onError(
                                messageFromUnknown(err, "Delete failed"),
                              );
                            }
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
