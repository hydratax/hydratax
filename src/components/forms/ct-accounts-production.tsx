"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { BankYearEndDesk } from "@/components/forms/bank-year-end-desk";
import { CtMissingBankChase } from "@/components/forms/ct-missing-bank-chase";
import { UkDateField } from "@/components/forms/uk-date-field";
import type { BankLedger, LivePlSummary } from "@/lib/bank-ledger";
import { money } from "@/lib/format";
import { AbbrInfo } from "@/components/desk/abbr-info";
import { bringForwardPriorYearAccounts } from "@/server/actions/prior-year-accounts";
import { PriorYearAccountsUploadButton } from "@/components/forms/prior-year-accounts-upload-button";

type Tx = {
  id: string;
  dated: string;
  description: string;
  amountPence: number;
  category: string;
};

type PeriodRange = {
  start: string;
  end: string;
};

function customStorageKey(clientId: string) {
  return `hydratax:ct600-custom:${clientId}`;
}

function dismissedStorageKey(clientId: string) {
  return `hydratax:ct600-dismissed:${clientId}`;
}

function periodKey(start: string, end: string) {
  return `${start}..${end}`;
}

function addDaysIso(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function computeNextPeriod(latestEnd: string): PeriodRange {
  const start = addDaysIso(latestEnd, 1);
  const s = new Date(`${start}T12:00:00Z`);
  const endDate = new Date(
    Date.UTC(s.getUTCFullYear() + 1, s.getUTCMonth(), s.getUTCDate() - 1, 12),
  );
  return { start, end: endDate.toISOString().slice(0, 10) };
}

function computePreviousPeriod(earliestStart: string): PeriodRange {
  const end = addDaysIso(earliestStart, -1);
  const e = new Date(`${end}T12:00:00Z`);
  const startDate = new Date(
    Date.UTC(e.getUTCFullYear() - 1, e.getUTCMonth(), e.getUTCDate() + 1, 12),
  );
  return { start: startDate.toISOString().slice(0, 10), end };
}

function notifyPeriodsChanged(clientId: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("hydratax:ct-periods-changed", { detail: { clientId } }),
    );
  }
}

function formatGbDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function computePeriodDraft(transactions: Tx[], start: string, end: string) {
  const inPeriod = transactions.filter(
    (t) => t.dated >= start && t.dated <= end,
  );
  let turnoverPence = 0;
  let expensesPence = 0;
  for (const t of inPeriod) {
    if (
      t.category === "transfer" ||
      t.category === "drawings" ||
      t.category === "dividends" ||
      t.category === "tax"
    ) {
      continue;
    }
    if (t.amountPence > 0) {
      turnoverPence += t.amountPence;
    } else if (t.amountPence < 0) {
      expensesPence += Math.abs(t.amountPence);
    }
  }
  return {
    turnoverPence,
    expensesPence,
    profitPence: turnoverPence - expensesPence,
    lineCount: inPeriod.length,
    inPeriod,
  };
}

/**
 * CT desk — Accounts Production (closed by default).
 * Shows a separate collapsible dropdown card for each accounting period
 * so the user always knows which period they are working in.
 */
export function CtAccountsProduction({
  clientId,
  clientSlug,
  clientEmail = null,
  periodStart,
  periodEnd,
  selectedStart = null,
  selectedEnd = null,
  periods = [],
  priorReturnPeriodEnds = [],
  transactions,
  ledger,
  pl,
}: {
  clientId: string;
  clientSlug: string;
  clientEmail?: string | null;
  periodStart: string;
  periodEnd: string;
  selectedStart?: string | null;
  selectedEnd?: string | null;
  periods?: PeriodRange[];
  priorReturnPeriodEnds?: string[];
  transactions: Tx[];
  ledger: BankLedger;
  pl: LivePlSummary;
  ctDraft?: {
    turnoverPence: number;
    expensesPence: number;
    profitPence: number;
    lineCount: number;
  };
}) {
  const router = useRouter();
  const [priorPending, startPrior] = useTransition();
  const [priorNotice, setPriorNotice] = useState<string | null>(null);
  const [customPeriods, setCustomPeriods] = useState<PeriodRange[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<PeriodRange | null>(null);
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");

  function persistPeriod(start: string, end: string) {
    if (!start || !end || end < start) return;
    const key = periodKey(start, end);
    if (dismissed.includes(key)) {
      const nextDismissed = dismissed.filter((k) => k !== key);
      setDismissed(nextDismissed);
      try {
        window.localStorage.setItem(
          dismissedStorageKey(clientId),
          JSON.stringify(nextDismissed),
        );
      } catch {
        /* ignore */
      }
    }
    const next = [
      ...customPeriods.filter((c) => !(c.start === start && c.end === end)),
      { start, end },
    ];
    setCustomPeriods(next);
    try {
      window.localStorage.setItem(
        customStorageKey(clientId),
        JSON.stringify(next),
      );
    } catch {
      /* ignore */
    }
    notifyPeriodsChanged(clientId);
  }

  function requestDeletePeriod(period: PeriodRange, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setPendingDelete(period);
  }

  function confirmDeletePeriod() {
    if (!pendingDelete) return;
    const period = pendingDelete;
    setPendingDelete(null);
    const key = periodKey(period.start, period.end);
    const nextDismissed = dismissed.includes(key)
      ? dismissed
      : [...dismissed, key];
    setDismissed(nextDismissed);
    try {
      window.localStorage.setItem(
        dismissedStorageKey(clientId),
        JSON.stringify(nextDismissed),
      );
    } catch {
      /* ignore */
    }
    const nextCustom = customPeriods.filter(
      (c) => !(c.start === period.start && c.end === period.end),
    );
    setCustomPeriods(nextCustom);
    try {
      window.localStorage.setItem(
        customStorageKey(clientId),
        JSON.stringify(nextCustom),
      );
    } catch {
      /* ignore */
    }
    notifyPeriodsChanged(clientId);
  }

  function addManualPeriod() {
    if (!newStart || !newEnd || newEnd < newStart) return;
    persistPeriod(newStart, newEnd);
    setNewStart("");
    setNewEnd("");
  }

  function addNextAccountingPeriod() {
    const latest = [...allPeriods]
      .sort((a, b) => a.end.localeCompare(b.end))
      .at(-1);
    const baseEnd = latest?.end ?? periodEnd;
    const { start, end } = computeNextPeriod(baseEnd);
    persistPeriod(start, end);
  }

  function addPreviousAccountingPeriod() {
    const earliest = [...allPeriods]
      .sort((a, b) => a.start.localeCompare(b.start))
      .at(0);
    const baseStart = earliest?.start ?? periodStart;
    const { start, end } = computePreviousPeriod(baseStart);
    persistPeriod(start, end);
  }

  useEffect(() => {
    function loadCustom() {
      try {
        const raw = window.localStorage.getItem(customStorageKey(clientId));
        if (!raw) {
          setCustomPeriods([]);
        } else {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            setCustomPeriods(
              parsed.filter(
                (p): p is PeriodRange =>
                  Boolean(p) &&
                  typeof p === "object" &&
                  typeof (p as PeriodRange).start === "string" &&
                  typeof (p as PeriodRange).end === "string",
              ),
            );
          }
        }
      } catch {
        setCustomPeriods([]);
      }
      try {
        const rawD = window.localStorage.getItem(dismissedStorageKey(clientId));
        const parsedD = rawD ? (JSON.parse(rawD) as unknown) : [];
        setDismissed(
          Array.isArray(parsedD)
            ? parsedD.filter((x): x is string => typeof x === "string")
            : [],
        );
      } catch {
        setDismissed([]);
      }
    }
    loadCustom();
    const onChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ clientId?: string }>).detail;
      if (!detail?.clientId || detail.clientId === clientId) {
        loadCustom();
      }
    };
    window.addEventListener("hydratax:ct-periods-changed", onChanged);
    return () => {
      window.removeEventListener("hydratax:ct-periods-changed", onChanged);
    };
  }, [clientId]);

  const allPeriods = useMemo(() => {
    const dismissedSet = new Set(dismissed);
    const map = new Map<string, PeriodRange>();
    for (const p of [...periods, ...customPeriods, { start: periodStart, end: periodEnd }]) {
      if (!p.start || !p.end) continue;
      if (dismissedSet.has(periodKey(p.start, p.end))) continue;
      map.set(`${p.start}:${p.end}`, { start: p.start, end: p.end });
    }
    return [...map.values()].sort((a, b) => b.end.localeCompare(a.end));
  }, [periods, customPeriods, dismissed, periodStart, periodEnd]);

  return (
    <div className="space-y-4">
      <div className="panel flex w-full flex-col gap-3 border-sea/30 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-sea">
            Add accounting period
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary text-xs"
              onClick={addPreviousAccountingPeriod}
            >
              + Previous accounting period
            </button>
            <button
              type="button"
              className="btn btn-secondary text-xs"
              onClick={addNextAccountingPeriod}
            >
              + Next accounting period
            </button>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className="text-[11px] font-semibold text-ink-soft">
              Start
            </label>
            <UkDateField
              className="input mt-1 w-full text-sm"
              value={newStart}
              onChange={(iso) => setNewStart(iso)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-ink-soft">
              End
            </label>
            <UkDateField
              className="input mt-1 w-full text-sm"
              value={newEnd}
              onChange={(iso) => setNewEnd(iso)}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary text-sm shadow-md"
            onClick={addManualPeriod}
          >
            Add period
          </button>
        </div>
      </div>

      <details open className="panel group overflow-hidden open:shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-sea">
            Accounts Production
          </p>
          <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
            {allPeriods.length} period{allPeriods.length === 1 ? "" : "s"}
          </span>
        </div>
        <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
          ▾
        </span>
      </summary>

      <div className="space-y-3 border-t border-line bg-sand/20 px-4 py-4">
        {allPeriods.map((period) => {
          const periodDraft = computePeriodDraft(
            transactions,
            period.start,
            period.end,
          );
          const periodPl: LivePlSummary =
            period.start === periodStart && period.end === periodEnd
              ? pl
              : {
                  ...pl,
                  turnoverPence: periodDraft.turnoverPence,
                  costOfSalesPence: 0,
                  grossProfitPence: periodDraft.turnoverPence,
                  expensesPence: periodDraft.expensesPence,
                  profitBeforeTaxPence: periodDraft.profitPence,
                  lineCount: periodDraft.lineCount,
                };
          const isSelectedPeriod =
            selectedStart === period.start && selectedEnd === period.end;
          return (
            <details
              key={`${period.start}:${period.end}`}
              open={isSelectedPeriod}
              onToggle={(e) => {
                if (e.currentTarget.open && !isSelectedPeriod) {
                  router.replace(
                    `/clients/${clientSlug}/accounts-pack?start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`,
                    { scroll: false },
                  );
                }
              }}
              className={`group/period rounded-xl border bg-white shadow-sm ${
                isSelectedPeriod ? "border-sea ring-1 ring-sea/30" : "border-line"
              }`}
            >
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-sea">
                    Accounting period
                  </p>
                  <p className="display mt-0.5 text-lg text-ink">
                    {formatGbDate(period.start)}
                    <span className="mx-2 text-ink-soft">→</span>
                    {formatGbDate(period.end)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="figures text-xs text-ink-soft">
                    {periodDraft.lineCount} line
                    {periodDraft.lineCount === 1 ? "" : "s"} · Profit draft{" "}
                    <strong className="text-ink">
                      {money(periodDraft.profitPence)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary px-2.5 py-1 text-xs transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                    onClick={(e) => requestDeletePeriod(period, e)}
                  >
                    Delete
                  </button>
                  <span className="shrink-0 text-ink-soft transition group-open/period:rotate-180">
                    ▾
                  </span>
                </div>
              </summary>

              <div className="space-y-4 border-t border-line px-4 py-4">
                {(() => {
                  const prevRange = computePreviousPeriod(period.start);
                  const prevDraft = computePeriodDraft(
                    transactions,
                    prevRange.start,
                    prevRange.end,
                  );
                  const hasPriorBankAccounts =
                    prevDraft.lineCount >= 5 &&
                    (prevDraft.turnoverPence > 0 || prevDraft.expensesPence > 0);
                  const hasPriorReturn = priorReturnPeriodEnds.some(
                    (end) => end < period.start,
                  );
                  const hasPriorOnSite = hasPriorBankAccounts || hasPriorReturn;
                  const unallocatedCount = periodDraft.inPeriod.filter(
                    (t) =>
                      t.category === "uncategorised" ||
                      t.category === "expense_queries" ||
                      t.category === "tax",
                  ).length;
                  return (
                    <div className="space-y-2 rounded-lg border border-sea/25 bg-sea/5 px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-ink">
                              {periodDraft.lineCount} bank line
                              {periodDraft.lineCount === 1 ? "" : "s"} in period
                            </span>
                            {unallocatedCount === 0 && periodDraft.lineCount > 0 ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                ✓ All transactions allocated
                              </span>
                            ) : unallocatedCount > 0 ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                {unallocatedCount} to classify / review
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-ink-soft">
                            {priorNotice ??
                              (hasPriorOnSite
                                ? "Previous year’s accounts were prepared on HydraTax."
                                : "Upload last year’s accounts to populate prior-year comparatives.")}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {hasPriorOnSite ? (
                            <button
                              type="button"
                              disabled={priorPending}
                              className="btn btn-secondary text-xs"
                              onClick={() => {
                                setPriorNotice(null);
                                startPrior(async () => {
                                  try {
                                    const res = await bringForwardPriorYearAccounts({
                                      clientId,
                                      periodStart: period.start,
                                      periodEnd: period.end,
                                    });
                                    setPriorNotice(
                                      `Brought forward ${res.populatedCount} prior-year figure${res.populatedCount === 1 ? "" : "s"}.`,
                                    );
                                    router.refresh();
                                  } catch {
                                    /* silent on desk */
                                  }
                                });
                              }}
                            >
                              {priorPending
                                ? "Bringing forward…"
                                : "Bring forward previous year values"}
                            </button>
                          ) : null}
                          <PriorYearAccountsUploadButton
                            clientId={clientId}
                            onUploaded={({
                              fileName,
                              populatedCount,
                              note8Count,
                            }) => {
                              setPriorNotice(
                                populatedCount > 0
                                  ? `Scanned ${fileName}: ${populatedCount} prior-year figure${populatedCount === 1 ? "" : "s"}${note8Count > 0 ? ` (${note8Count} Note 8 lines)` : ""}.`
                                  : `Uploaded ${fileName}.`,
                              );
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <CtMissingBankChase
                  clientId={clientId}
                  periodStart={period.start}
                  periodEnd={period.end}
                  datedIsos={transactions.map((t) => t.dated)}
                  clientEmail={clientEmail}
                  deskLabel="CT"
                />

                <div className="rounded-lg border border-line bg-sand/40 p-4">
                  <p className="inline-flex items-center gap-1 text-xs font-bold uppercase text-ink-soft">
                    Corporation Tax
                    <AbbrInfo code="CT" />
                    draft (from bank) · {formatGbDate(period.start)} →{" "}
                    {formatGbDate(period.end)}
                  </p>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex justify-between">
                      <dt>Turnover</dt>
                      <dd className="mono">{money(periodDraft.turnoverPence)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Expenses</dt>
                      <dd className="mono">{money(periodDraft.expensesPence)}</dd>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <dt>Profit draft</dt>
                      <dd className="mono">{money(periodDraft.profitPence)}</dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-xs text-ink-soft">
                    From {periodDraft.lineCount} categorised company bank line
                    {periodDraft.lineCount === 1 ? "" : "s"} in this period.
                    Review heads below, then enter or import the trial balance in
                    the filing form.
                  </p>
                  <Link
                    href={`/clients/${clientSlug}/bank`}
                    className="btn btn-secondary mt-3 text-xs"
                  >
                    Open Bank →
                  </Link>
                </div>

                <BankYearEndDesk
                  clientId={clientId}
                  clientSlug={clientSlug}
                  initialLedger={ledger}
                  initialPl={periodPl}
                  periodStart={period.start}
                  periodEnd={period.end}
                  transactions={periodDraft.inPeriod.map((t) => ({
                    id: t.id,
                    description: t.description,
                    category: t.category,
                    amountPence: t.amountPence,
                    dated: t.dated,
                  }))}
                />
              </div>
            </details>
          );
        })}
      </div>
    </details>

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/40 p-4"
          role="presentation"
          onClick={() => setPendingDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm delete accounting period"
            className="w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="display text-xl text-ink">
              Delete accounting period?
            </h3>
            <p className="mt-2 text-sm text-ink-soft">
              Are you sure you want to remove{" "}
              <strong className="text-ink">
                {formatGbDate(pendingDelete.start)} →{" "}
                {formatGbDate(pendingDelete.end)}
              </strong>
              ?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-secondary text-sm"
                onClick={() => setPendingDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700"
                onClick={confirmDeletePeriod}
              >
                Delete period
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
