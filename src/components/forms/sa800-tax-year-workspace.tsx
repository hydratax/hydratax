"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  filingSaTaxYear,
  formatSaTaxYearRange,
  parseSaTaxYearLabel,
  saCardUrgencyClass,
  saFilingUrgency,
  saTaxYearFromStartYear,
  saUrgencyLabel,
  type SaTaxYear,
} from "@/lib/sa-tax-year";
import { AbbrInfo } from "@/components/desk/abbr-info";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { Sa800TaxYearActionsMenu } from "@/components/forms/sa800-tax-year-actions-menu";
import { deleteSa800Return } from "@/server/actions/sa800";
import { isSubmittedFilingStatus } from "@/lib/amendment-revision";

type ReturnRow = {
  id: string;
  taxYear: string;
  status: string;
};

/**
 * Tax-year picker for partnership SA800 — same desk flow as Self Assessment.
 */
export function Sa800TaxYearWorkspace({
  baseHref,
  activeYear,
  returns,
  clientId,
  clientName = "client",
  contactEmail = null,
  children,
}: {
  baseHref: string;
  activeYear: string | null;
  returns: ReturnRow[];
  clientId: string;
  clientName?: string;
  contactEmail?: string | null;
  children?: ReactNode;
}) {
  const router = useRouter();
  const filingYear = useMemo(() => filingSaTaxYear(), []);
  const rootRef = useRef<HTMLDivElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [extraYears, setExtraYears] = useState<string[]>([]);
  const [hiddenYears, setHiddenYears] = useState<string[]>([]);
  const [removedYears, setRemovedYears] = useState<string[]>([]);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [pending, start] = useTransition();

  const yearCards = useMemo(() => {
    const fromReturns = returns.map((r) => r.taxYear);
    const labels = Array.from(
      new Set([filingYear.label, ...fromReturns, ...extraYears]),
    ).filter(
      (l) => !hiddenYears.includes(l) && !removedYears.includes(l),
    );

    const cards: Array<{ year: SaTaxYear; match: ReturnRow | null }> = [];
    for (const label of labels) {
      const y = parseSaTaxYearLabel(label);
      if (!y) continue;
      const match = returns.find((r) => r.taxYear === y.label) ?? null;
      cards.push({ year: y, match });
    }
    cards.sort((a, b) => b.year.label.localeCompare(a.year.label));
    return cards;
  }, [
    filingYear.label,
    returns,
    extraYears,
    hiddenYears,
    removedYears,
  ]);

  const [mode, setMode] = useState<"pick" | "file">(
    activeYear ? "file" : "pick",
  );

  useEffect(() => {
    setMode(activeYear ? "file" : "pick");
  }, [activeYear]);

  useEffect(() => {
    if (mode !== "file") return;
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [mode, activeYear]);

  useEffect(() => {
    if (!addMenuOpen) return;
    function onDoc(e: MouseEvent) {
      if (!addMenuRef.current?.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [addMenuOpen]);

  function openFiling(year: SaTaxYear) {
    setErr(null);
    const url = new URL(baseHref, window.location.origin);
    url.searchParams.set("year", year.label);
    setMode("file");
    router.push(`${url.pathname}?${url.searchParams.toString()}`);
  }

  function backToPick() {
    setMode("pick");
    router.push(baseHref);
  }

  function addYearLabel(label: string) {
    const y = parseSaTaxYearLabel(label);
    if (!y) {
      setErr("Could not resolve that tax year.");
      return;
    }
    setErr(null);
    setRemovedYears((prev) => prev.filter((x) => x !== y.label));
    setHiddenYears((prev) => prev.filter((x) => x !== y.label));
    setExtraYears((prev) =>
      prev.includes(y.label) ? prev : [...prev, y.label],
    );
    setMsg(`Added tax year ${y.label}`);
    setAddMenuOpen(false);
  }

  function addPreviousYear() {
    const oldest = yearCards[yearCards.length - 1];
    const start = oldest
      ? Number(oldest.year.label.slice(0, 4)) - 1
      : Number(filingYear.label.slice(0, 4)) - 1;
    addYearLabel(saTaxYearFromStartYear(start).label);
  }

  function addNextYear() {
    const newest = yearCards[0];
    const start = newest
      ? Number(newest.year.label.slice(0, 4)) + 1
      : Number(filingYear.label.slice(0, 4)) + 1;
    addYearLabel(saTaxYearFromStartYear(start).label);
  }

  function deleteYear(year: SaTaxYear) {
    start(async () => {
      setErr(null);
      try {
        await deleteSa800Return({ clientId, taxYear: year.label });
        setRemovedYears((prev) =>
          prev.includes(year.label) ? prev : [...prev, year.label],
        );
        setExtraYears((prev) => prev.filter((x) => x !== year.label));
        setMsg(`Removed ${year.label}`);
        router.refresh();
        if (activeYear === year.label) backToPick();
      } catch {
        /* freeze */
      }
    });
  }

  if (mode === "file" && activeYear) {
    const active = parseSaTaxYearLabel(activeYear);
    if (!active) {
      return (
        <div className="panel p-5 text-sm text-ink-soft">
          Unknown tax year.
          <button
            type="button"
            className="btn btn-secondary ml-3 text-sm"
            onClick={backToPick}
          >
            ← Tax years
          </button>
        </div>
      );
    }
    return (
      <div
        ref={rootRef}
        id="sa800-tax-return"
        className="space-y-6 scroll-mt-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex flex-wrap items-center gap-1 text-xs font-bold uppercase tracking-[0.12em] text-sea">
              Filing ·
              <span className="inline-flex items-center gap-0.5">
                SA800
                <AbbrInfo code="SA800" />
              </span>{" "}
              <span className="figures">{active.label}</span>
            </p>
            <p className="mt-1 text-sm text-ink-soft">
              Expand each section to add details
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary text-sm"
            onClick={backToPick}
          >
            ← Tax years
          </button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div ref={rootRef} id="sa800-tax-return" className="space-y-3 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="display text-2xl text-ink">Tax return</h2>
        </div>
        <div className={`relative ${addMenuOpen ? "z-40" : ""}`} ref={addMenuRef}>
          <button
            type="button"
            className="btn btn-primary inline-flex items-center gap-2 shadow-md"
            aria-expanded={addMenuOpen}
            aria-haspopup="menu"
            onClick={() => setAddMenuOpen((o) => !o)}
          >
            Add tax year
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              aria-hidden
              className={`transition ${addMenuOpen ? "rotate-180" : ""}`}
            >
              <path
                d="M2.5 4.5 6 8l3.5-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          {addMenuOpen ? (
            <div
              role="menu"
              className="absolute right-0 z-50 mt-1.5 w-56 rounded-xl border border-line bg-white py-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                className="block w-full px-3.5 py-2.5 text-left text-sm text-ink hover:bg-sand/70"
                onClick={addPreviousYear}
              >
                Add previous year
              </button>
              <button
                type="button"
                role="menuitem"
                className="block w-full px-3.5 py-2.5 text-left text-sm text-ink hover:bg-sand/70"
                onClick={addNextYear}
              >
                Add next year
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <FormErrorBanner error={err} />
      {msg ? <p className="text-sm text-ok">{msg}</p> : null}

      <ul className="space-y-3 overflow-visible">
        {yearCards.map(({ year, match }) => {
          const status = match?.status ?? "none";
          const submitted = isSubmittedFilingStatus(status);
          const isDraft = status === "draft";
          const urgency = saFilingUrgency(year, status);
          const badge = isDraft
            ? "Draft"
            : submitted
              ? "Complete"
              : saUrgencyLabel(urgency, submitted);
          return (
            <li key={year.label} className="relative overflow-visible">
              <details
                className={`panel group overflow-visible ${saCardUrgencyClass(urgency, submitted)}`}
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 marker:content-none [&::-webkit-details-marker]:hidden">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="figures text-xl font-semibold text-ink">
                        {year.label}
                      </span>
                      <span className="figures text-xs text-ink-soft">
                        {formatSaTaxYearRange(year)}
                      </span>
                      {badge ? (
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                            submitted
                              ? "bg-emerald-50 text-emerald-800"
                              : isDraft
                                ? "bg-sand text-ink"
                                : urgency === "overdue"
                                  ? "bg-red-50 text-red-800"
                                  : "bg-sea/10 text-sea"
                          }`}
                        >
                          {badge}
                        </span>
                      ) : (
                        <span className="rounded-md border border-line px-2 py-0.5 text-xs font-semibold text-ink-soft">
                          Not started
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <div
                      className="inline-flex overflow-hidden rounded-lg border border-sea/40 bg-white shadow-sm"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                    >
                      <button
                        type="button"
                        className="px-3 py-2 text-sm font-semibold text-sea hover:bg-sea/5 disabled:opacity-50"
                        disabled={pending}
                        onClick={() => openFiling(year)}
                      >
                        Open return →
                      </button>
                      <Sa800TaxYearActionsMenu
                        label="▾"
                        ctx={{
                          clientId,
                          clientName,
                          contactEmail,
                          taxYearLabel: year.label,
                          statusLabel: badge || "Not started",
                          returnId: match?.id ?? null,
                        }}
                        onOpenReturn={() => openFiling(year)}
                        onDelete={() => deleteYear(year)}
                      />
                    </div>
                    <span
                      className="text-xl leading-none text-ink group-open:hidden"
                      aria-hidden
                    >
                      ▾
                    </span>
                    <span
                      className="hidden text-xl leading-none text-ink group-open:inline"
                      aria-hidden
                    >
                      ▴
                    </span>
                  </div>
                </summary>
                {match?.id ? (
                  <div className="space-y-3 border-t border-line px-4 pb-4 pt-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
                      <a
                        href={`/api/clients/${clientId}/sa800/${match.id}/sa800.pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-sea hover:underline"
                      >
                        View SA800
                      </a>
                      <a
                        href={`/api/clients/${clientId}/sa800/${match.id}/summary.pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-sea hover:underline"
                      >
                        View summary
                      </a>
                    </div>
                  </div>
                ) : null}
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
