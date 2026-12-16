"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { UkDateField } from "@/components/forms/uk-date-field";
import {
  emptySa800Draft,
  SA800_EXPENSE_LINES,
  type Sa800Draft,
  type Sa800Partner,
} from "@/lib/sa800/schema";
import { calculateSa800 } from "@/lib/sa800/calculate";
import {
  saveSa800Draft,
  submitSa800Draft,
  type Sa800Stored,
} from "@/server/actions/sa800";
import { messageFromUnknown } from "@/lib/action-error";
import { FormErrorBanner } from "@/components/forms/form-error-banner";

function L({
  label,
  box,
  children,
  className = "",
}: {
  label: string;
  box?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`mb-1 flex flex-col gap-0.5 ${className}`}>
      <span className="label mb-0 text-xs leading-snug">
        {box ? <span className="font-semibold text-sea">{box} · </span> : null}
        {label}
      </span>
      <span className="mt-0.5 block">{children}</span>
    </label>
  );
}

function Money({
  value,
  onChange,
  readOnly,
}: {
  value: number;
  onChange?: (n: number) => void;
  readOnly?: boolean;
}) {
  return (
    <input
      className="input figures text-right placeholder:text-ink-soft/50"
      type="text"
      inputMode="decimal"
      placeholder="0"
      readOnly={readOnly}
      value={value === 0 ? "" : String(value)}
      onChange={(e) => {
        if (readOnly || !onChange) return;
        const raw = e.target.value.trim().replace(/,/g, "");
        if (raw === "") {
          onChange(0);
          return;
        }
        if (!/^\d*\.?\d*$/.test(raw)) return;
        onChange(Number(raw) || 0);
      }}
    />
  );
}

function SubHead({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-4 border-b border-line pb-1 text-sm font-semibold text-ink">
      {children}
    </h3>
  );
}

function Section({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details className="panel group overflow-visible" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 marker:content-none [&::-webkit-details-marker]:hidden">
        <span className="display text-xl text-ink">{title}</span>
        <span className="inline-flex items-center gap-2">
          <span className="text-xs font-semibold text-ink-soft group-open:hidden">
            Expand
          </span>
          <span className="hidden text-xs font-semibold text-ink-soft group-open:inline">
            Hide
          </span>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-soft transition group-open:rotate-180 group-open:border-sea/40 group-open:text-sea">
            <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden>
              <path
                d="M2.5 4.5 6 8l3.5-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-line px-4 pb-4 pt-3">
        {children}
      </div>
    </details>
  );
}

function ExpenseLine({
  totalBox,
  disBox,
  label,
  value,
  disallowable,
  onChange,
  onDisallowableChange,
}: {
  totalBox: string;
  disBox: string;
  label: string;
  value: number;
  disallowable: number;
  onChange: (n: number) => void;
  onDisallowableChange: (n: number) => void;
}) {
  const [showDis, setShowDis] = useState(disallowable > 0);
  useEffect(() => {
    if (disallowable > 0) setShowDis(true);
  }, [disallowable]);

  return (
    <div className="grid gap-2 border-b border-line/60 py-2 sm:grid-cols-[1fr_7rem_7rem] sm:items-end">
      <div className="min-w-0">
        <p className="text-xs leading-snug text-ink">
          <span className="font-semibold text-sea">{totalBox}</span>
          {showDis ? (
            <>
              {" "}
              / <span className="font-semibold text-sea">{disBox}</span>
            </>
          ) : null}{" "}
          · {label}
        </p>
        {!showDis ? (
          <button
            type="button"
            className="mt-0.5 text-[11px] font-semibold text-sea hover:underline"
            onClick={() => setShowDis(true)}
          >
            Add disallowable ({disBox})
          </button>
        ) : null}
      </div>
      <Money value={value} onChange={onChange} />
      {showDis ? (
        <Money value={disallowable} onChange={onDisallowableChange} />
      ) : (
        <span className="hidden sm:block" />
      )}
    </div>
  );
}

function gbp(n: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(n);
}

export function Sa800Wizard({
  clientId,
  clientName,
  partnershipUtr = "",
  initial,
  taxYear,
}: {
  clientId: string;
  clientName: string;
  partnershipUtr?: string;
  initial: Sa800Stored | null;
  taxYear: string;
}) {
  const [draft, setDraft] = useState<Sa800Draft>(() =>
    emptySa800Draft({
      ...(initial?.draft ?? {}),
      taxYear,
      partnershipName:
        initial?.draft?.partnershipName || clientName || "",
      partnershipUtr:
        initial?.draft?.partnershipUtr || partnershipUtr || "",
    }),
  );
  const [saved, setSaved] = useState<Sa800Stored | null>(initial);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [showDetailed, setShowDetailed] = useState(
    () =>
      !(initial?.draft?.useSimplified ?? true) ||
      (initial?.draft?.box329 ?? 0) > 0 ||
      SA800_EXPENSE_LINES.some(
        (l) => (initial?.draft?.[l.totalKey] ?? 0) > 0,
      ),
  );
  const [pending, start] = useTransition();
  const calc = calculateSa800(draft);

  function patch<K extends keyof Sa800Draft>(key: K, value: Sa800Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function patchPartner(id: string, patchFields: Partial<Sa800Partner>) {
    setDraft((d) => ({
      ...d,
      partners: d.partners.map((p) =>
        p.id === id ? { ...p, ...patchFields } : p,
      ),
    }));
  }

  return (
    <div className="space-y-4">
      <Section title="Accounting period & questions">
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Description of trade or profession" className="sm:col-span-2">
            <input
              className="input"
              value={draft.tradeDescription}
              onChange={(e) => patch("tradeDescription", e.target.value)}
            />
          </L>
          <L label="Accounting period start" box="3.4">
            <UkDateField
              className="input figures"
              value={draft.booksFrom}
              onChange={(iso) => patch("booksFrom", iso)}
            />
          </L>
          <L label="Accounting period end" box="3.5">
            <UkDateField
              className="input figures"
              value={draft.booksTo}
              onChange={(iso) => patch("booksTo", iso)}
            />
          </L>
          <L label="Date partnership started" box="3.7">
            <UkDateField
              className="input figures"
              value={draft.startedDate}
              onChange={(iso) => patch("startedDate", iso)}
            />
          </L>
          <L label="Date partnership ceased" box="3.8">
            <UkDateField
              className="input figures"
              value={draft.ceasedDate}
              onChange={(iso) => patch("ceasedDate", iso)}
            />
          </L>
        </div>
        <div className="mt-2 space-y-2 text-sm text-ink">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.traditionalAccounting}
              onChange={(e) =>
                patch("traditionalAccounting", e.target.checked)
              }
            />
            <span>
              <span className="font-semibold text-sea">3.9</span> · Traditional
              accounting (not cash basis)
            </span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.noTradingIncome}
              onChange={(e) => patch("noTradingIncome", e.target.checked)}
            />
            <span>
              <span className="font-semibold text-sea">3.10</span> · No trading
              income pages needed
            </span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.accountsDoNotCoverPeriod}
              onChange={(e) =>
                patch("accountsDoNotCoverPeriod", e.target.checked)
              }
            />
            <span>
              <span className="font-semibold text-sea">3.11</span> · Accounts do
              not cover the full period
            </span>
          </label>
        </div>

        <SubHead>Questions 1–6</SubHead>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {(
            [
              ["q1UkProperty", "Q1 · UK property income"],
              ["q2Foreign", "Q2 · Foreign income"],
              ["q3Trade", "Q3 · Trade or profession"],
              ["q4ChargeableAssets", "Q4 · Chargeable assets disposed"],
              ["q5SpecialPartners", "Q5 · Company / non-resident partner"],
              ["q6Ukeig", "Q6 · UKEIG / EEIG"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(e) => patch(key, e.target.checked)}
              />
              {label}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.exportGoods}
              onChange={(e) => {
                patch("exportGoods", e.target.checked);
                if (e.target.checked) patch("exportNeither", false);
              }}
            />
            Export goods
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.exportServices}
              onChange={(e) => {
                patch("exportServices", e.target.checked);
                if (e.target.checked) patch("exportNeither", false);
              }}
            />
            Export services
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.exportNeither}
              onChange={(e) => {
                patch("exportNeither", e.target.checked);
                if (e.target.checked) {
                  patch("exportGoods", false);
                  patch("exportServices", false);
                }
              }}
            />
            Neither
          </label>
        </div>
      </Section>

      <Section title="Capital allowances" defaultOpen={false}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <L label="Annual Investment Allowance" box="3.13A">
            <Money
              value={draft.box313A}
              onChange={(n) => patch("box313A", n)}
            />
          </L>
          <L label="Zero-emission goods vehicle allowance" box="3.14">
            <Money value={draft.box314} onChange={(n) => patch("box314", n)} />
          </L>
          <L label="Balancing charges (AIA / related)" box="3.14A">
            <Money
              value={draft.box314A}
              onChange={(n) => patch("box314A", n)}
            />
          </L>
          <L label="Capital allowances at 18%" box="3.16">
            <Money value={draft.box316} onChange={(n) => patch("box316", n)} />
          </L>
          <L label="Balancing charges (18% pool)" box="3.16A">
            <Money
              value={draft.box316A}
              onChange={(n) => patch("box316A", n)}
            />
          </L>
          <L label="Capital allowances at 6%" box="3.18">
            <Money value={draft.box318} onChange={(n) => patch("box318", n)} />
          </L>
          <L label="Zero-emission car allowance" box="3.18A">
            <Money
              value={draft.box318A}
              onChange={(n) => patch("box318A", n)}
            />
          </L>
          <L label="Electric charge-point allowance" box="3.18B">
            <Money
              value={draft.box318B}
              onChange={(n) => patch("box318B", n)}
            />
          </L>
          <L label="Structures and Buildings Allowance" box="3.20">
            <Money value={draft.box320} onChange={(n) => patch("box320", n)} />
          </L>
          <L label="Freeports / enhanced allowances" box="3.21">
            <Money value={draft.box321} onChange={(n) => patch("box321", n)} />
          </L>
          <L label="Other balancing charges" box="3.17">
            <Money value={draft.box317} onChange={(n) => patch("box317", n)} />
          </L>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <L label="Total capital allowances" box="3.22">
            <Money value={calc.box322} readOnly />
          </L>
          <L label="Total balancing charges" box="3.23">
            <Money value={calc.box323} readOnly />
          </L>
        </div>
      </Section>

      <Section title="Income and expenses">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.useSimplified}
            onChange={(e) => {
              patch("useSimplified", e.target.checked);
              if (!e.target.checked) setShowDetailed(true);
            }}
          />
          Turnover under £90,000 — use simplified boxes 3.24 to 3.26
        </label>

        {draft.useSimplified ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <L
              label="Turnover including other receipts and goods taken"
              box="3.24"
            >
              <Money
                value={draft.box324 || draft.box329}
                onChange={(n) => {
                  patch("box324", n);
                  patch("box329", n);
                }}
              />
            </L>
            <L
              label="Expenses allowable for tax (incl. capital allowances)"
              box="3.25"
            >
              <Money
                value={draft.box325}
                onChange={(n) => patch("box325", n)}
              />
            </L>
            <L label="Net profit for this accounting period" box="3.26">
              <Money value={calc.box326} readOnly />
            </L>
          </div>
        ) : null}

        {draft.useSimplified && !showDetailed ? (
          <button
            type="button"
            className="text-sm font-semibold text-sea hover:underline"
            onClick={() => setShowDetailed(true)}
          >
            Show full expense boxes (3.29–3.73)
          </button>
        ) : null}

        {!draft.useSimplified || showDetailed ? (
          <>
            <SubHead>Detailed income and expenses (page 4)</SubHead>
            <div className="flex flex-wrap gap-4 text-sm">
              <span className="text-ink-soft">VAT in boxes 3.29–3.64:</span>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="sa800-vat"
                  checked={draft.vatFiguresIncludeVat === true}
                  onChange={() => patch("vatFiguresIncludeVat", true)}
                />
                Include VAT
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="sa800-vat"
                  checked={draft.vatFiguresIncludeVat === false}
                  onChange={() => patch("vatFiguresIncludeVat", false)}
                />
                Exclude VAT
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="Sales / business income (turnover)" box="3.29">
                <Money
                  value={draft.box329}
                  onChange={(n) => {
                    patch("box329", n);
                    if (draft.useSimplified) patch("box324", n);
                  }}
                />
              </L>
              <L label="Other income / profits" box="3.50">
                <Money
                  value={draft.box350}
                  onChange={(n) => patch("box350", n)}
                />
              </L>
            </div>

            <SubHead>Expenses</SubHead>
            <div className="hidden text-[11px] font-semibold text-ink-soft sm:grid sm:grid-cols-[1fr_7rem_7rem]">
              <span />
              <span className="text-right">Total £</span>
              <span className="text-right">Disallowable £</span>
            </div>
            <div>
              {SA800_EXPENSE_LINES.map((line) => (
                <ExpenseLine
                  key={line.totalKey}
                  totalBox={line.totalBox}
                  disBox={line.disBox}
                  label={line.label}
                  value={draft[line.totalKey]}
                  disallowable={draft[line.disKey]}
                  onChange={(n) => patch(line.totalKey, n)}
                  onDisallowableChange={(n) => patch(line.disKey, n)}
                />
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <L label="Gross profit / (loss)" box="3.49">
                <Money value={calc.box349} readOnly />
              </L>
              <L label="Total expenses (3.51–3.63)" box="3.64">
                <Money value={calc.box364} readOnly />
              </L>
              <L label="Net profit / (loss)" box="3.65">
                <Money value={calc.box365} readOnly />
              </L>
            </div>

            <SubHead>Tax adjustments</SubHead>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <L label="Disallowable expenses" box="3.66">
                <Money value={calc.box366} readOnly />
              </L>
              <L
                label="Goods taken for personal use and other adjustments"
                box="3.67"
              >
                <Money
                  value={draft.box367}
                  onChange={(n) => patch("box367", n)}
                />
              </L>
              <L label="Balancing charges" box="3.68">
                <Money value={calc.box368} readOnly />
              </L>
              <L label="Total additions" box="3.69">
                <Money value={calc.box369} readOnly />
              </L>
              <L label="Capital allowances" box="3.70">
                <Money value={calc.box370} readOnly />
              </L>
              <L label="Other deductions" box="3.71">
                <Money
                  value={draft.box371}
                  onChange={(n) => patch("box371", n)}
                />
              </L>
              <L label="Total deductions" box="3.72">
                <Money value={calc.box372} readOnly />
              </L>
              <L
                label="Net business profit for tax purposes"
                box="3.73"
                className="sm:col-span-2"
              >
                <Money value={calc.box373} readOnly />
              </L>
            </div>
          </>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Taxable profit" box="3.83">
            <Money value={calc.box383} readOnly />
          </L>
          <L label="Allowable loss" box="3.84">
            <Money value={calc.box384} readOnly />
          </L>
        </div>
        <p className="figures text-sm font-semibold text-ink">
          Profit for allocation: {gbp(calc.profitBeforeAllocation)}
        </p>
      </Section>

      <Section title="Partnership statement">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-soft">
            Shares total {calc.sharePctTotal.toFixed(1)}%
            {calc.sharePctBalanced ? "" : " — must equal 100%"}
          </p>
          <button
            type="button"
            className="btn btn-secondary text-sm"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                partners: [
                  ...d.partners,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    nino: "",
                    sharePct: 0,
                  },
                ],
              }))
            }
          >
            Add partner
          </button>
        </div>
        <div className="space-y-3">
          {draft.partners.map((p, i) => (
            <div
              key={p.id}
              className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-4"
            >
              <L label={`Partner ${i + 1} name`} className="sm:col-span-2">
                <input
                  className="input"
                  value={p.name}
                  onChange={(e) =>
                    patchPartner(p.id, { name: e.target.value })
                  }
                />
              </L>
              <L label="NINO">
                <input
                  className="input figures"
                  value={p.nino}
                  onChange={(e) =>
                    patchPartner(p.id, { nino: e.target.value })
                  }
                />
              </L>
              <L label="Share %">
                <input
                  className="input figures text-right"
                  inputMode="decimal"
                  value={p.sharePct || ""}
                  onChange={(e) =>
                    patchPartner(p.id, {
                      sharePct: Number(e.target.value) || 0,
                    })
                  }
                />
              </L>
              <p className="figures text-sm text-ink-soft sm:col-span-4">
                Profit share{" "}
                {gbp(
                  calc.partnerShares.find((x) => x.id === p.id)?.profitShare ??
                    0,
                )}
              </p>
              {draft.partners.length > 2 ? (
                <button
                  type="button"
                  className="text-left text-xs font-semibold text-ink-soft hover:text-ink sm:col-span-4"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      partners: d.partners.filter((x) => x.id !== p.id),
                    }))
                  }
                >
                  Remove partner
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Declaration" defaultOpen={false}>
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Name">
            <input
              className="input"
              value={draft.declarationName}
              onChange={(e) => patch("declarationName", e.target.value)}
            />
          </L>
          <L label="Capacity">
            <input
              className="input"
              value={draft.declarationCapacity}
              onChange={(e) => patch("declarationCapacity", e.target.value)}
            />
          </L>
          <L label="Declaration date">
            <UkDateField
              className="input figures"
              value={draft.declarationDate}
              onChange={(iso) => patch("declarationDate", iso)}
            />
          </L>
          <L label="Additional information" box="3.116" className="sm:col-span-2">
            <textarea
              className="input min-h-[80px]"
              value={draft.additionalInfo}
              onChange={(e) => patch("additionalInfo", e.target.value)}
            />
          </L>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending}
            onClick={() => {
              setError("");
              setMsg("");
              start(async () => {
                try {
                  const row = await saveSa800Draft({ clientId, draft });
                  setSaved(row);
                  setMsg("Draft saved.");
                } catch (err) {
                  setError(messageFromUnknown(err, "Could not save draft"));
                }
              });
            }}
          >
            {pending ? "Saving…" : "Save draft"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={pending || !saved}
            onClick={() => {
              setError("");
              setMsg("");
              start(async () => {
                try {
                  const row = await saveSa800Draft({ clientId, draft });
                  const submitted = await submitSa800Draft({
                    clientId,
                    taxYear: row.taxYear,
                  });
                  setSaved(submitted);
                  setMsg("Return marked complete.");
                } catch (err) {
                  setError(messageFromUnknown(err, "Could not complete"));
                }
              });
            }}
          >
            Mark complete
          </button>
          {saved ? (
            <>
              <a
                className="btn btn-primary"
                href={`/api/clients/${clientId}/sa800/${saved.id}/sa800.pdf`}
                target="_blank"
                rel="noreferrer"
              >
                Download SA800
              </a>
              <a
                className="btn btn-secondary"
                href={`/api/clients/${clientId}/sa800/${saved.id}/summary.pdf`}
                target="_blank"
                rel="noreferrer"
              >
                Summary
              </a>
            </>
          ) : null}
        </div>
        {saved ? (
          <p className="text-sm text-ink-soft">
            Status: {saved.status}
            {saved.submittedAt
              ? ` · ${new Date(saved.submittedAt).toLocaleString("en-GB")}`
              : ""}
          </p>
        ) : null}
        <FormErrorBanner error={error} />
        {msg ? <p className="text-sm text-ok">{msg}</p> : null}
      </Section>
    </div>
  );
}
