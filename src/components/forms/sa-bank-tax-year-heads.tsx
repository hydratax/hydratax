"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  formatSaTaxYearRange,
  saTaxYearContainingDate,
  type SaTaxYear,
} from "@/lib/sa-tax-year";
import {
  SA103F_HEAD_META,
  SA_ALLOCATE_CHOICE_LABEL,
  bankCategoryToSaField,
  detectRecurringSaIncomeForm,
  isSaIncomeHead,
  resolveAllocateTarget,
  saHeadDisplayPence,
  suggestSaFormForCategory,
  type SaAllocateChoice,
  type SaAllocateForm,
  type SaFormSuggestSignals,
  type SaSelfEmploymentMoneyField,
} from "@/server/bank/sa-box-map";
import {
  applyBankSaHeadToReturn,
  applyBankSaHeadsBulk,
} from "@/server/actions/sa-bank-apply";
import {
  previewMissingSaBankStatementsEmail,
  requestMissingSaBankStatements,
} from "@/server/actions/sa-bank-missing-request";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { messageFromUnknown } from "@/lib/action-error";
import {
  formatMissingPeriodPhrase,
  missingMonthsForTaxYearLabel,
  missingPeriodIsoBounds,
} from "@/lib/bank/missing-statement-months";
import { parseMtdItsaFile } from "@/lib/mtd/parse-mtd-itsa-file";
import { itsaQuartersForTaxYear } from "@/lib/mtd/itsa-quarters";
import { MtdFileUploadButton } from "@/components/forms/mtd-file-upload-button";
import { applyMtdItsaFiguresToSa100 } from "@/server/actions/mtd-itsa";
import {
  amendmentCardLabel,
  isFilingRevisionLocked,
  isSubmittedFilingStatus,
} from "@/lib/amendment-revision";

type EmailActivity = {
  id: string;
  sentAt: string;
  toEmail: string;
  periodPhrase: string;
  taxYear: string;
};

type EmailDraft = {
  taxYear: string;
  periodPhrase: string;
  periodStart: string;
  periodEnd: string;
  toEmail: string;
  subject: string;
  message: string;
};

type Tx = {
  id: string;
  dated: string;
  description: string;
  amountPence: number;
  category: string;
  confidence: string;
};

function gbp(pence: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(pence / 100);
}

function shortFormLabel(choice: SaAllocateChoice) {
  if (choice === "unallocated") return "unallocated";
  if (choice === "sa105") return "SA105";
  if (choice === "sa102") return "SA102";
  return "SA103F";
}

/** Desk allocate targets — user can freely switch between SA102, SA103F, SA105, or keep unallocated. */
const CHOICE_OPTIONS: SaAllocateChoice[] = [
  "sa102",
  "sa103f",
  "sa105",
  "unallocated",
];

/** MTD for Income Tax quarterly card — live on the desk from 6 April 2027. */
function showMtdItsaCard(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  return y > 2027 || (y === 2027 && (m > 3 || (m === 3 && d >= 6)));
}

/**
 * bankbee SA desk — bank lines by UK tax year, allocate to SA103F / SA105.
 */
export function SaBankTaxYearHeads({
  clientId,
  taxpayerId,
  transactions,
  formSignals = {},
  clientEmail,
  returns = [],
}: {
  clientId: string;
  taxpayerId: string;
  transactions: Tx[];
  formSignals?: SaFormSuggestSignals;
  clientEmail?: string | null;
  /** SA returns for this person — drives AR Form Allocations cards + locks. */
  returns?: Array<{
    taxYear: string;
    status: string;
    amendmentIndex?: number | null;
    locked?: boolean | null;
  }>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [allocOpen, setAllocOpen] = useState(true);
  const [openYears, setOpenYears] = useState<Record<string, boolean>>({});
  const [openHeads, setOpenHeads] = useState<Record<string, boolean>>({});
  const [headSearch, setHeadSearch] = useState<Record<string, string>>({});
  const [formByHead, setFormByHead] = useState<
    Record<string, SaAllocateChoice>
  >({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);
  const [emailModalError, setEmailModalError] = useState<string | null>(null);
  const [emailActivity, setEmailActivity] = useState<EmailActivity[]>([]);

  const allDates = useMemo(
    () => transactions.map((t) => t.dated),
    [transactions],
  );

  const byYear = useMemo(() => {
    const map = new Map<string, { year: SaTaxYear; txs: Tx[] }>();
    const unassigned: Tx[] = [];
    for (const tx of transactions) {
      const y = saTaxYearContainingDate(tx.dated);
      if (!y) {
        unassigned.push(tx);
        continue;
      }
      const slot = map.get(y.label) ?? { year: y, txs: [] };
      slot.txs.push(tx);
      map.set(y.label, slot);
    }
    const years = [...map.values()].sort((a, b) =>
      b.year.label.localeCompare(a.year.label),
    );
    return { years, unassigned };
  }, [transactions]);

  function suggestionForHead(
    field: SaSelfEmploymentMoneyField,
    rows: Tx[],
  ): { form: SaAllocateForm; reason: string | null } {
    if (isSaIncomeHead(field)) {
      return detectRecurringSaIncomeForm(rows, formSignals);
    }
    const cats = rows.map((r) => r.category);
    const votes = cats.map((c) => suggestSaFormForCategory(c, formSignals));
    const score = { sa103f: 0, sa105: 0 };
    for (const v of votes) {
      if (v === "sa105") score.sa105 += 1;
      else score.sa103f += 1;
    }
    return {
      form: score.sa105 >= score.sa103f ? "sa105" : "sa103f",
      reason: null,
    };
  }

  function defaultFormForHead(
    field: SaSelfEmploymentMoneyField,
    rows: Tx[],
  ): SaAllocateForm {
    return suggestionForHead(field, rows).form;
  }

  function choiceFor(
    headKey: string,
    field: SaSelfEmploymentMoneyField,
    rows: Tx[],
  ): SaAllocateChoice {
    return formByHead[headKey] ?? defaultFormForHead(field, rows);
  }

  function headsForYear(txs: Tx[]) {
    const byField = new Map<SaSelfEmploymentMoneyField, Tx[]>();
    const review: Tx[] = [];
    for (const tx of txs) {
      const field = bankCategoryToSaField(tx.category);
      if (!field) {
        review.push(tx);
        continue;
      }
      const list = byField.get(field) ?? [];
      list.push(tx);
      byField.set(field, list);
    }
    const heads = SA103F_HEAD_META.map((meta) => {
      const rows = byField.get(meta.field) ?? [];
      if (!rows.length) return null;
      const amountPence = saHeadDisplayPence(meta.field, rows);
      return { ...meta, rows, amountPence };
    }).filter(Boolean) as Array<{
      field: SaSelfEmploymentMoneyField;
      box: string;
      label: string;
      rows: Tx[];
      amountPence: number;
    }>;
    return { heads, review };
  }

  function allocate(
    taxYear: string,
    field: SaSelfEmploymentMoneyField,
    key: string,
    form: SaAllocateForm,
    amendmentIndex = 0,
  ) {
    setError(null);
    setOk(null);
    setBusyKey(key);
    start(async () => {
      try {
        const res = await applyBankSaHeadToReturn({
          clientId,
          taxpayerId,
          taxYear,
          field,
          form,
          amendmentIndex,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setOk(res.message);
        router.refresh();
      } catch (err) {
        setError(messageFromUnknown(err, "Could not allocate"));
      } finally {
        setBusyKey(null);
      }
    });
  }

  function allocateAllYear(
    taxYear: string,
    heads: Array<{
      field: SaSelfEmploymentMoneyField;
      rows: Tx[];
    }>,
    amendmentIndex = 0,
  ) {
    const prefix = `${taxYear}:AR${amendmentIndex}`;
    const payload = heads
      .map((h) => {
        const key = `${prefix}:${h.field}`;
        const choice = choiceFor(key, h.field, h.rows);
        if (choice === "unallocated") return null;
        return { field: h.field, form: choice };
      })
      .filter(Boolean) as Array<{ field: string; form: SaAllocateForm }>;

    if (!payload.length) {
      setError(
        "Every head is set to Keep unallocated — choose a form for at least one.",
      );
      return;
    }

    const key = `all:${prefix}`;
    setError(null);
    setOk(null);
    setBusyKey(key);
    start(async () => {
      try {
        const res = await applyBankSaHeadsBulk({
          clientId,
          taxpayerId,
          taxYear,
          amendmentIndex,
          heads: payload,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setOk(res.message);
        router.refresh();
      } catch (err) {
        setError(messageFromUnknown(err, "Could not allocate all heads"));
      } finally {
        setBusyKey(null);
      }
    });
  }

  function openEmailPopup(
    taxYear: string,
    periodPhrase: string,
    periodStart: string,
    periodEnd: string,
    key: string,
  ) {
    setError(null);
    setOk(null);
    setEmailModalError(null);
    setBusyKey(key);
    start(async () => {
      try {
        const res = await previewMissingSaBankStatementsEmail({
          clientId,
          taxpayerId,
          taxYear,
          periodStart,
          periodEnd,
          periodPhrase,
          toEmail: clientEmail || undefined,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setEmailDraft({
          taxYear,
          periodPhrase,
          periodStart,
          periodEnd,
          toEmail: res.toEmail,
          subject: res.subject,
          message: res.message,
        });
      } catch (err) {
        setError(messageFromUnknown(err, "Could not open email draft"));
      } finally {
        setBusyKey(null);
      }
    });
  }

  function sendEmailFromPopup() {
    if (!emailDraft) return;
    const draft = emailDraft;
    setEmailModalError(null);
    setBusyKey("email-send");
    start(async () => {
      try {
        if (!draft.toEmail.trim()) {
          setEmailModalError("Confirm the client email address.");
          return;
        }
        const res = await requestMissingSaBankStatements({
          clientId,
          taxpayerId,
          taxYear: draft.taxYear,
          periodStart: draft.periodStart,
          periodEnd: draft.periodEnd,
          periodPhrase: draft.periodPhrase,
          toEmail: draft.toEmail.trim(),
          subject: draft.subject,
          message: draft.message,
        });
        if (!res.ok) {
          setEmailModalError(res.error);
          return;
        }
        setEmailDraft(null);
        setOk(res.message);
        setEmailActivity((prev) => [
          {
            id: crypto.randomUUID(),
            sentAt: res.sentAt,
            toEmail: res.toEmail,
            periodPhrase: draft.periodPhrase,
            taxYear: draft.taxYear,
          },
          ...prev,
        ]);
        router.refresh();
      } catch (err) {
        setEmailModalError(messageFromUnknown(err, "Could not send email"));
      } finally {
        setBusyKey(null);
      }
    });
  }

  function formatSentAt(iso: string) {
    try {
      return new Date(iso).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  }

  if (!transactions.length) return null;

  const yearCardCount = byYear.years.reduce((n, { year }) => {
    const yearReturns = returns.filter((r) => r.taxYear === year.label);
    const revCount = yearReturns.length
      ? new Set(yearReturns.map((r) => Number(r.amendmentIndex) || 0)).size
      : 1;
    return n + Math.max(revCount, 1);
  }, 0);

  return (
    <div
      id="sa-bank-tax-year-heads"
      data-tour="sa-bank-allocations"
      className="space-y-4"
    >
      <FormErrorBanner error={error} />
      {ok ? <p className="text-sm text-ok">{ok}</p> : null}

      <details
        className="group rounded-xl border border-line bg-white transition-colors [&:not([open])]:hover:bg-sea/10"
        open={allocOpen}
        onToggle={(e) => {
          if (e.target !== e.currentTarget) return;
          setAllocOpen((e.target as HTMLDetailsElement).open);
        }}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
          <div>
            <p className="font-semibold text-ink">Form Allocations</p>
            <p className="mt-0.5 text-xs text-ink-soft">
              {yearCardCount} tax year{yearCardCount === 1 ? "" : "s"} ·{" "}
              {transactions.length} transaction
              {transactions.length === 1 ? "" : "s"}
            </p>
          </div>
          <span
            className="shrink-0 text-xl leading-none text-ink transition group-open:rotate-180"
            aria-hidden
          >
            ▾
          </span>
        </summary>

        <div className="space-y-3 border-t border-line p-3">
      {byYear.years.flatMap(({ year, txs }) => {
        const yearReturns = returns.filter((r) => r.taxYear === year.label);
        const revisions =
          yearReturns.length > 0
            ? [
                ...new Map(
                  yearReturns.map((r) => [
                    Number(r.amendmentIndex) || 0,
                    r,
                  ]),
                ).values(),
              ].sort(
                (a, b) =>
                  (Number(a.amendmentIndex) || 0) -
                  (Number(b.amendmentIndex) || 0),
              )
            : [
                {
                  taxYear: year.label,
                  status: "draft",
                  amendmentIndex: 0,
                  locked: false,
                },
              ];
        // Always show AR0; append AR drafts as duplicate year cards.
        const cards = revisions.length
          ? revisions
          : [
              {
                taxYear: year.label,
                status: "draft",
                amendmentIndex: 0,
                locked: false,
              },
            ];

        return cards.map((rev) => {
        const amendmentIndex = Number(rev.amendmentIndex) || 0;
        const cardKey = `${year.label}:AR${amendmentIndex}`;
        const locked = isFilingRevisionLocked({
          status: rev.status,
          amendmentIndex,
          locked: rev.locked,
        });
        const yearOpen = openYears[cardKey] ?? false;
        const { heads, review } = headsForYear(txs);
        const coverage = missingMonthsForTaxYearLabel(year.label, allDates);
        const missing = coverage?.missingMonths ?? [];
        const periodPhrase = coverage
          ? formatMissingPeriodPhrase(coverage)
          : null;
        const bounds = coverage ? missingPeriodIsoBounds(coverage) : null;
        const emailKey = `email:${cardKey}`;
        const titleLabel = amendmentCardLabel(year.label, amendmentIndex);
        return (
          <details
            key={cardKey}
            open={yearOpen}
            className={`rounded-xl border border-line bg-white transition-colors [&:not([open])]:hover:bg-sea/10 ${locked ? "opacity-95" : ""}`}
            onToggle={(e) => {
              e.stopPropagation();
              setOpenYears((prev) => ({
                ...prev,
                [cardKey]: (e.target as HTMLDetailsElement).open,
              }));
            }}
          >
            <summary className="cursor-pointer list-none px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">
                    Tax year {titleLabel}
                    {locked ? (
                      <span className="ml-2 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        {isSubmittedFilingStatus(rev.status)
                          ? "Submitted · locked"
                          : "Locked"}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-ink-soft">
                    {formatSaTaxYearRange(year)} · {txs.length} transaction
                    {txs.length === 1 ? "" : "s"}
                    {missing.length
                      ? ` · ${missing.length} month${missing.length === 1 ? "" : "s"} missing`
                      : " · statements complete to date"}
                  </p>
                </div>
                <span className="text-xl leading-none text-ink" aria-hidden>
                  ▾
                </span>
              </div>
            </summary>

            <div className="space-y-2 border-t border-line px-3 py-3">
              {showMtdItsaCard() ? (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line bg-white px-3 py-2.5">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-ink">
                    MTD for Income Tax · quarterly updates
                  </p>
                  <p className="mt-0.5 text-xs text-ink-soft">
                    Upload a bridging CSV/TXT to fill SA103F boxes. Updates are
                    cumulative summaries — the annual return is still due 31
                    January. Deadlines:{" "}
                    {itsaQuartersForTaxYear(
                      Number(year.label.slice(0, 4)),
                    )
                      .map(
                        (q) =>
                          `Q${q.index} by ${q.due.slice(8, 10)}/${q.due.slice(5, 7)}`,
                      )
                      .join(" · ")}
                    .
                  </p>
                </div>
                <MtdFileUploadButton
                  disabled={pending}
                  onFile={async (file) => {
                    setError(null);
                    setOk(null);
                    const parsed = await parseMtdItsaFile(file);
                    if (!parsed.ok) {
                      setError(parsed.error);
                      return;
                    }
                    start(async () => {
                      try {
                        const res = await applyMtdItsaFiguresToSa100({
                          clientId,
                          taxpayerId,
                          taxYear: year.label,
                          figures: parsed.figures as Record<string, number>,
                        });
                        if (!res.ok) {
                          setError(
                            "error" in res
                              ? String(res.error)
                              : "Could not apply MTD file",
                          );
                          return;
                        }
                        setOk(
                          `Filled ${res.filledCount} SA103F box${res.filledCount === 1 ? "" : "es"} from MTD file for ${year.label}`,
                        );
                        router.refresh();
                      } catch (err) {
                        setError(messageFromUnknown(err));
                      }
                    });
                  }}
                />
              </div>
              ) : null}
              {missing.length && periodPhrase && bounds ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  <p className="font-semibold">SA · Missing bank statements</p>
                  <p className="mt-0.5 break-words text-amber-900/90">
                    {periodPhrase}
                  </p>
                  <div className="mt-2">
                    <button
                      type="button"
                      className="btn btn-secondary text-xs"
                      disabled={pending}
                      onClick={() =>
                        openEmailPopup(
                          year.label,
                          periodPhrase,
                          bounds.startIso,
                          bounds.endIso,
                          emailKey,
                        )
                      }
                    >
                      {busyKey === emailKey
                        ? "Opening…"
                        : "Email client for these statements"}
                    </button>
                  </div>
                </div>
              ) : null}
              {heads.length === 0 && review.length === 0 ? (
                <p className="px-1 text-sm text-ink-soft">
                  No categorised lines in this year yet.
                </p>
              ) : null}

              {(
                [
                  {
                    kind: "income" as const,
                    heading: "Income",
                    items: heads.filter((h) => isSaIncomeHead(h.field)),
                  },
                  {
                    kind: "expense" as const,
                    heading: "Expenses",
                    items: heads.filter((h) => !isSaIncomeHead(h.field)),
                  },
                ] as const
              )
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <div key={group.kind} className="space-y-2">
                    <div className="flex items-center justify-between px-1 pt-1">
                      <p
                        className={`text-[11px] font-bold uppercase tracking-[0.12em] ${
                          group.kind === "income"
                            ? "text-emerald-700"
                            : "text-amber-800"
                        }`}
                      >
                        {group.heading} · {group.items.length}
                      </p>
                      <span
                        className={`mono text-xs font-semibold ${
                          group.kind === "income"
                            ? "text-emerald-700"
                            : "text-amber-800"
                        }`}
                      >
                        {gbp(
                          group.items.reduce((s, h) => s + h.amountPence, 0),
                        )}
                      </span>
                    </div>
                    {group.items.map((head) => {
                      const isIncome = group.kind === "income";
                      const headKey = `${year.label}:AR${amendmentIndex}:${head.field}`;
                      const headOpen = openHeads[headKey] ?? false;
                      const suggestion = suggestionForHead(
                        head.field,
                        head.rows,
                      );
                      const formChoice = choiceFor(
                        headKey,
                        head.field,
                        head.rows,
                      );
                      const target =
                        formChoice === "unallocated"
                          ? null
                          : resolveAllocateTarget(formChoice, head.field);
                      const boxTitle =
                        target?.boxLabel ?? `Box ${head.box} · ${head.label}`;
                      return (
                        <div
                          key={headKey}
                          className={`rounded-lg border border-line border-l-4 ${
                            isIncome
                              ? "border-l-emerald-600 bg-emerald-50/30"
                              : "border-l-amber-500 bg-amber-50/20"
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                            <button
                              type="button"
                              className="min-w-0 flex-1 text-left"
                              onClick={() =>
                                setOpenHeads((prev) => ({
                                  ...prev,
                                  [headKey]: !headOpen,
                                }))
                              }
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                    isIncome
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-900"
                                  }`}
                                >
                                  {isIncome ? "Income" : "Expense"}
                                </span>
                                <p className="text-sm font-semibold text-ink">
                                  {boxTitle}
                                </p>
                              </div>
                              <p className="mt-0.5 text-xs text-ink-soft">
                                {head.rows.length} transaction
                                {head.rows.length === 1 ? "" : "s"} ·{" "}
                                {gbp(head.amountPence)}
                                {formChoice === "unallocated" ? (
                                  <> · kept unallocated</>
                                ) : formChoice === "sa102" ? (
                                  <> · employment</>
                                ) : formChoice === "sa105" ? (
                                  <> · UK property</>
                                ) : (
                                  <> · self-employment</>
                                )}
                              </p>
                              {suggestion.reason ? (
                                <p className="mt-1 inline-flex items-center rounded-full border border-sea/25 bg-sea/5 px-2.5 py-0.5 text-[11px] font-semibold text-sea">
                                  {suggestion.reason}
                                </p>
                              ) : null}
                            </button>
                      <label className="flex items-center gap-1 text-xs text-ink-soft">
                        <span className="sr-only">Allocate to form</span>
                        <select
                          className="input py-1 text-xs"
                          value={formChoice}
                          disabled={pending || locked}
                          onChange={(e) =>
                            setFormByHead((prev) => ({
                              ...prev,
                              [headKey]: e.target.value as SaAllocateChoice,
                            }))
                          }
                        >
                          {CHOICE_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {SA_ALLOCATE_CHOICE_LABEL[f]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="btn btn-primary text-xs"
                        disabled={
                          pending || locked || formChoice === "unallocated"
                        }
                        onClick={() => {
                          if (locked || formChoice === "unallocated") return;
                          allocate(
                            year.label,
                            head.field,
                            headKey,
                            formChoice,
                            amendmentIndex,
                          );
                        }}
                      >
                        {busyKey === headKey
                          ? "Allocating…"
                          : locked
                            ? "Locked"
                            : formChoice === "unallocated"
                              ? "Unallocated"
                              : `Allocate to ${shortFormLabel(formChoice)}`}
                      </button>
                      <button
                        type="button"
                        className="px-1 text-ink-soft"
                        aria-label={headOpen ? "Collapse" : "Expand"}
                        onClick={() =>
                          setOpenHeads((prev) => ({
                            ...prev,
                            [headKey]: !headOpen,
                          }))
                        }
                      >
                        {headOpen ? "▾" : "›"}
                      </button>
                    </div>
                    {headOpen ? (
                      <div className="border-t border-line/80">
                        <div className="px-3 pt-2">
                          <label
                            className="sr-only"
                            htmlFor={`sa-head-search-${headKey}`}
                          >
                            Search transactions
                          </label>
                          <input
                            id={`sa-head-search-${headKey}`}
                            type="search"
                            className="input w-full text-sm"
                            placeholder="Search this list…"
                            value={headSearch[headKey] ?? ""}
                            onChange={(e) =>
                              setHeadSearch((prev) => ({
                                ...prev,
                                [headKey]: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <ul className="max-h-48 space-y-1 overflow-auto px-3 py-2 text-sm">
                          {head.rows
                            .slice()
                            .sort((a, b) => b.dated.localeCompare(a.dated))
                            .filter((row) => {
                              const q = (headSearch[headKey] ?? "")
                                .trim()
                                .toLowerCase();
                              if (!q) return true;
                              return (
                                row.description.toLowerCase().includes(q) ||
                                row.dated.includes(q) ||
                                gbp(row.amountPence)
                                  .toLowerCase()
                                  .includes(q)
                              );
                            })
                            .map((row) => (
                              <li
                                key={row.id}
                                className="flex justify-between gap-3 border-b border-line/50 py-1 last:border-0"
                              >
                                <span className="min-w-0">
                                  <span className="mono text-xs text-ink-soft">
                                    {row.dated}
                                  </span>{" "}
                                  <span className="text-ink">
                                    {row.description.split("\x1f")[0].trim()}
                                  </span>
                                </span>
                                <span
                                  className={`mono shrink-0 ${
                                    row.amountPence < 0
                                      ? "text-danger"
                                      : "text-ok"
                                  }`}
                                >
                                  {gbp(row.amountPence)}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                );
              })}
                  </div>
                ))}

              {review.length > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2.5">
                  <p className="text-sm font-semibold text-ink">
                    Needs review (not mapped to a form box yet)
                  </p>
                  <p className="text-xs text-ink-soft">
                    {review.length} transaction
                    {review.length === 1 ? "" : "s"} ·{" "}
                    {gbp(
                      review.reduce((s, t) => s + t.amountPence, 0),
                    )}{" "}
                    — reassign in books before allocating.
                  </p>
                </div>
              ) : null}

              {heads.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <p className="text-xs text-ink-soft">
                    {
                      heads.filter((h) => {
                        const c = choiceFor(
                          `${year.label}:${h.field}`,
                          h.field,
                          h.rows,
                        );
                        return c !== "unallocated";
                      }).length
                    }{" "}
                    of {heads.length} head
                    {heads.length === 1 ? "" : "s"} will allocate · rest stay
                    unallocated
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary text-sm"
                    disabled={pending || locked}
                    onClick={() =>
                      allocateAllYear(year.label, heads, amendmentIndex)
                    }
                  >
                    {busyKey === `all:${year.label}:AR${amendmentIndex}`
                      ? "Allocating all…"
                      : locked
                        ? "Locked"
                        : "Allocate all heads"}
                  </button>
                </div>
              ) : null}
            </div>
          </details>
        );
        });
      })}
        </div>
      </details>

      {byYear.unassigned.length > 0 ? (
        <p className="text-xs text-ink-soft">
          {byYear.unassigned.length} line
          {byYear.unassigned.length === 1 ? "" : "s"} could not be dated into a
          tax year.
        </p>
      ) : null}

      {emailActivity.length > 0 ? (
        <div className="rounded-xl border border-line bg-white px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-soft">
            Email activity
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {emailActivity.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/60 py-1.5 last:border-0"
              >
                <span className="text-ink">
                  Missing statements email · {row.taxYear} → {row.toEmail}
                </span>
                <span className="mono shrink-0 text-xs text-ink-soft">
                  {formatSentAt(row.sentAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {emailDraft ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
          role="presentation"
          onClick={() => !pending && setEmailDraft(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Email client for missing bank statements"
            className="w-full max-w-lg rounded-2xl border border-line bg-white p-5 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="display text-2xl text-ink">Email client</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Confirm the address and wording, then send.
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-xl leading-none text-ink-soft hover:bg-sand hover:text-ink"
                aria-label="Close"
                disabled={pending}
                onClick={() => setEmailDraft(null)}
              >
                ×
              </button>
            </div>

            <FormErrorBanner error={emailModalError} />

            <div className="mt-4 space-y-3">
              <label className="block text-sm">
                <span className="font-semibold text-ink">To</span>
                <input
                  type="email"
                  className="input mt-1 w-full"
                  value={emailDraft.toEmail}
                  disabled={pending}
                  onChange={(e) =>
                    setEmailDraft((d) =>
                      d ? { ...d, toEmail: e.target.value } : d,
                    )
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="font-semibold text-ink">Subject</span>
                <input
                  type="text"
                  className="input mt-1 w-full"
                  value={emailDraft.subject}
                  disabled={pending}
                  onChange={(e) =>
                    setEmailDraft((d) =>
                      d ? { ...d, subject: e.target.value } : d,
                    )
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="font-semibold text-ink">Message</span>
                <textarea
                  className="input mt-1 min-h-[14rem] w-full resize-y font-normal"
                  value={emailDraft.message}
                  disabled={pending}
                  onChange={(e) =>
                    setEmailDraft((d) =>
                      d ? { ...d, message: e.target.value } : d,
                    )
                  }
                />
              </label>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn btn-secondary text-sm"
                disabled={pending}
                onClick={() => setEmailDraft(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-sm"
                disabled={pending}
                onClick={sendEmailFromPopup}
              >
                {busyKey === "email-send" ? "Sending…" : "Send email"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
