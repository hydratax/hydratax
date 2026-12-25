"use client";

import { UkDateField } from "@/components/forms/uk-date-field";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  emptySa100Draft,
  employmentRowSchema,
  seDisallowableBreakdownTotal,
  seExpensesBreakdownTotal,
  type Sa100Draft,
} from "@/lib/sa100/schema";
import { calculateSa302 } from "@/lib/sa100/calculate";
import { TAX_YEAR_LABEL } from "@/lib/sa100/rates-2025-26";
import { saveSa100Draft, submitSa100Return } from "@/server/actions/sa100";
import {
  gatherFraudMetadata,
  warmFraudHeaders,
} from "@/components/fraud-metadata";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { AddressFields } from "@/components/forms/address-fields";
import { SaReturnDocuments } from "@/components/forms/sa-return-documents";
import {
  GatewayCredentialsFields,
  gatewayCredentialsReady,
} from "@/components/forms/gateway-credentials-fields";
import { supplementCodesForDraft } from "@/lib/sa100/forms-catalog";
import { extractStatementInBrowser } from "@/lib/bank/extract-statement-browser";
import { parseP60P45Text } from "@/lib/sa100/parse-p60-p45-text";
import { uploadClientDocument } from "@/server/actions/documents";
import { saBookCategory } from "@/lib/sa-taxpayer";
import { parseSaTaxYearLabel } from "@/lib/sa-tax-year";

type WizardStepId =
  | "pages"
  | "employment"
  | "self_employment"
  | "uk_property"
  | "income"
  | "reliefs"
  | "finish"
  | "preview";

function buildActiveSteps(draft: Pick<Sa100Draft, "hasEmployment" | "hasSelfEmployment" | "hasUkProperty">): WizardStepId[] {
  const s: WizardStepId[] = ["pages"];
  if (draft.hasEmployment) s.push("employment");
  if (draft.hasSelfEmployment) s.push("self_employment");
  if (draft.hasUkProperty) s.push("uk_property");
  s.push("income", "reliefs", "finish", "preview");
  return s;
}

function gbp(n: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(n);
}

/** Local calendar day as yyyy-mm-dd (not UTC — avoids wrong UK date near midnight). */
function todayIsoLocal() {
  const n = new Date();
  const p = (x: number) => String(x).padStart(2, "0");
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
}

function L({
  label,
  box,
  children,
  className = "",
  required,
  invalid,
  fieldId,
}: {
  label: string;
  box?: string;
  children: React.ReactNode;
  className?: string;
  required?: boolean;
  invalid?: boolean;
  fieldId?: string;
}) {
  return (
    <label
      id={fieldId}
      className={`mb-1 flex flex-col gap-0.5 ${invalid ? "rounded-lg ring-2 ring-red-400 ring-offset-2" : ""} ${className}`}
    >
      <span className="label mb-0 text-xs leading-snug">
        {box ? <span className="font-semibold text-sea">{box} · </span> : null}
        {label}
        {required ? (
          <span className="ml-1 font-semibold text-red-700" aria-hidden>
            *
          </span>
        ) : null}
      </span>
      <span className="mt-0.5 block">{children}</span>
    </label>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
  invalid,
  inputId,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  invalid?: boolean;
  inputId?: string;
}) {
  return (
    <input
      id={inputId}
      className={`input ${invalid ? "border-red-500 bg-red-50 focus:border-red-600 focus:ring-red-200" : ""}`}
      type={type}
      value={value}
      placeholder={placeholder}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value)}
    />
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
      className="input placeholder:text-ink-soft/50"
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

type SeExpenseKey =
  | "seCostOfGoods"
  | "seCisSubcontractors"
  | "seWages"
  | "seCarVanTravel"
  | "seRentPowerInsurance"
  | "seRepairs"
  | "sePhoneOffice"
  | "seAdvertising"
  | "seInterest"
  | "seBankCharges"
  | "seBadDebts"
  | "seProfessionalFees"
  | "seDepreciation"
  | "seOtherExpensesDetail";

const SE_EXPENSE_LINES: Array<{
  box: string;
  label: string;
  key: SeExpenseKey;
  disKey: `${SeExpenseKey}Disallowable`;
}> = [
  {
    box: "17",
    label: "Cost of goods bought for resale or goods used",
    key: "seCostOfGoods",
    disKey: "seCostOfGoodsDisallowable",
  },
  {
    box: "18",
    label: "Construction industry – payments to subcontractors",
    key: "seCisSubcontractors",
    disKey: "seCisSubcontractorsDisallowable",
  },
  {
    box: "19",
    label: "Wages, salaries and other staff costs",
    key: "seWages",
    disKey: "seWagesDisallowable",
  },
  {
    box: "20",
    label: "Car, van and travel expenses",
    key: "seCarVanTravel",
    disKey: "seCarVanTravelDisallowable",
  },
  {
    box: "21",
    label: "Rent, rates, power and insurance costs",
    key: "seRentPowerInsurance",
    disKey: "seRentPowerInsuranceDisallowable",
  },
  {
    box: "22",
    label: "Repairs and maintenance of property and equipment",
    key: "seRepairs",
    disKey: "seRepairsDisallowable",
  },
  {
    box: "23",
    label: "Phone, fax, stationery and other office costs",
    key: "sePhoneOffice",
    disKey: "sePhoneOfficeDisallowable",
  },
  {
    box: "24",
    label: "Advertising and business entertainment costs",
    key: "seAdvertising",
    disKey: "seAdvertisingDisallowable",
  },
  {
    box: "25",
    label: "Interest on bank and other loans",
    key: "seInterest",
    disKey: "seInterestDisallowable",
  },
  {
    box: "26",
    label: "Bank, credit card and other financial charges",
    key: "seBankCharges",
    disKey: "seBankChargesDisallowable",
  },
  {
    box: "27",
    label: "Irrecoverable debts written off",
    key: "seBadDebts",
    disKey: "seBadDebtsDisallowable",
  },
  {
    box: "28",
    label: "Accountancy, legal and other professional fees",
    key: "seProfessionalFees",
    disKey: "seProfessionalFeesDisallowable",
  },
  {
    box: "29",
    label: "Depreciation and loss or profit on sale of assets",
    key: "seDepreciation",
    disKey: "seDepreciationDisallowable",
  },
  {
    box: "30",
    label: "Other business expenses",
    key: "seOtherExpensesDetail",
    disKey: "seOtherExpensesDetailDisallowable",
  },
];

function ExpenseLine({
  box,
  label,
  value,
  disallowable,
  onChange,
  onDisallowableChange,
}: {
  box: string;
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
    <div className="space-y-1.5">
      <L label={label} box={box}>
        <Money value={value} onChange={onChange} />
      </L>
      <label className="flex items-center gap-2 text-xs text-ink-soft">
        <input
          type="checkbox"
          className="size-4 rounded border-line"
          checked={showDis}
          onChange={(e) => {
            const on = e.target.checked;
            setShowDis(on);
            if (!on) onDisallowableChange(0);
          }}
        />
        Disallowable
      </label>
      {showDis ? (
        <L label="Disallowable amount" box={`${box}d`}>
          <Money value={disallowable} onChange={onDisallowableChange} />
        </L>
      ) : null}
    </div>
  );
}

function Section({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      className="group rounded-xl border border-line bg-white open:shadow-sm"
      open={defaultOpen || undefined}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold uppercase tracking-[0.06em] text-sea marker:content-none [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <span className="text-xs font-semibold normal-case tracking-normal text-ink-soft group-open:hidden">
          Add details
        </span>
        <span className="hidden text-xs font-semibold normal-case tracking-normal text-ink-soft group-open:inline">
          Hide
        </span>
      </summary>
      <div className="grid items-start gap-x-3 gap-y-4 border-t border-line px-4 py-3 sm:grid-cols-2">
        {children}
      </div>
    </details>
  );
}

function SubHead({ children }: { children: ReactNode }) {
  return (
    <p className="sm:col-span-2 pt-1 text-xs font-semibold uppercase tracking-[0.06em] text-ink-soft first:pt-0">
      {children}
    </p>
  );
}

function YN({
  label,
  value,
  onChange,
  invalid,
  fieldId,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  invalid?: boolean;
  fieldId?: string;
}) {
  return (
    <div
      id={fieldId}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
        invalid
          ? "border-red-500 bg-red-50/70 ring-2 ring-red-400/50"
          : "border-line"
      }`}
    >
      <div>
        <p className="text-sm font-medium">{label}</p>
        {invalid ? (
          <p className="mt-0.5 text-xs font-semibold text-red-700">
            Select Yes to continue
          </p>
        ) : null}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className={`btn text-sm ${value ? "btn-primary" : "btn-ghost"}`}
          onClick={() => onChange(true)}
        >
          Yes
        </button>
        <button
          type="button"
          className={`btn text-sm ${!value ? "btn-primary" : "btn-ghost"}`}
          onClick={() => onChange(false)}
        >
          No
        </button>
      </div>
    </div>
  );
}

export function Sa100Wizard({
  clientId,
  clientName,
  contactEmail = null,
  utr,
  nino,
  taxpayerId = null,
  companyName = null,
  taxYear = TAX_YEAR_LABEL,
  initial,
  initialReturnId = null,
  amendmentIndex = 0,
  readOnly = false,
  bankUploadHref,
}: {
  clientId: string;
  clientName: string;
  contactEmail?: string | null;
  utr?: string | null;
  nino?: string | null;
  /** Director / shareholder id when filing personal SA from a company desk */
  taxpayerId?: string | null;
  /** Limited company name — pre-fills employment employer when empty */
  companyName?: string | null;
  /** e.g. 2025-26 */
  taxYear?: string;
  initial?: Partial<Sa100Draft> | null;
  /** Existing draft id so remounts keep PDF downloads + Submit */
  initialReturnId?: string | null;
  /** AR1–AR5 revision index (0 = original). */
  amendmentIndex?: number;
  /** Locked filed return — view only. */
  readOnly?: boolean;
  /** Link to bank statement upload & allocation review section. */
  bankUploadHref?: string;
}) {
  const router = useRouter();
  const [p60BusyIdx, setP60BusyIdx] = useState<number | null>(null);
  const [p60SummaryByIdx, setP60SummaryByIdx] = useState<Record<number, string>>(
    {},
  );
  const yearMeta = useMemo(
    () => parseSaTaxYearLabel(taxYear || initial?.taxYear || TAX_YEAR_LABEL),
    [taxYear, initial?.taxYear],
  );
  const [draft, setDraft] = useState(() => {
    const year =
      parseSaTaxYearLabel(taxYear || initial?.taxYear || "") ||
      parseSaTaxYearLabel(TAX_YEAR_LABEL);
    const base = emptySa100Draft({
      utr: utr ?? "",
      nino: nino ?? "",
      email: contactEmail ?? "",
      ...(initial ?? {}),
      ...(taxYear ? { taxYear } : {}),
    });
    // Books dates follow the selected accounting year when not already set.
    if (year) {
      if (!base.seBooksFrom) base.seBooksFrom = year.start;
      if (!base.seBooksTo) base.seBooksTo = year.end;
      if (!base.taxYear) base.taxYear = year.label;
    }
    // Do not invent employer / company name onto the return — only what the
    // accountant enters (or what was already saved on the draft).
    void companyName;
    // Prefill TR8 date with today when empty.
    if (!base.declarationDate.trim()) {
      base.declarationDate = todayIsoLocal();
    }
    return base;
  });
  const activeSteps = useMemo(
    () => buildActiveSteps(draft),
    [draft.hasEmployment, draft.hasSelfEmployment, draft.hasUkProperty],
  );
  const [i, setI] = useState(() =>
    Math.min(
      Math.max(0, Number(initial?.wizardStep) || 0),
      buildActiveSteps(draft).length - 1,
    ),
  );
  const [pending, start] = useTransition();
  /** Distinguishes Save vs Submit so both buttons do not say “Saving…/Submitting…”. */
  const [busyKind, setBusyKind] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitFailureNote, setSubmitFailureNote] = useState<string | null>(
    null,
  );
  const [ok, setOk] = useState<string | null>(null);
  const [returnId, setReturnId] = useState<string | null>(
    initialReturnId ?? null,
  );
  const [natureConfirmed, setNatureConfirmed] = useState(
    () => Boolean((initial?.seDescription ?? "").trim()),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, true>>({});
  const [ggUserId, setGgUserId] = useState("");
  const [ggPassword, setGgPassword] = useState("");
  const [rememberPassword, setRememberPassword] = useState(false);
  const [hasSavedPassword, setHasSavedPassword] = useState(false);
  /** Live HMRC Transaction Engine submit (SA100 + SA102/103/105 subset). */
  const submitLive = true;
  const topRef = useRef<HTMLDivElement>(null);

  const calc = useMemo(() => calculateSa302(draft), [draft]);
  const poaYears = useMemo(() => {
    const label = draft.taxYear || taxYear || TAX_YEAR_LABEL;
    const start = Number(String(label).split("-")[0]);
    // Tax year 2025-26 → balancing + POA due 31 Jan 2027 / 31 July 2027.
    const janYear = Number.isFinite(start) ? start + 2 : new Date().getFullYear() + 1;
    return { janYear, julyYear: janYear };
  }, [draft.taxYear, taxYear]);
  const packSupplements = useMemo(
    () => supplementCodesForDraft(draft),
    [draft],
  );
  const patch = (p: Partial<Sa100Draft>) =>
    setDraft((d) => emptySa100Draft({ ...d, ...p }));
  const safeI = Math.min(i, activeSteps.length - 1);
  const step = activeSteps[safeI]!;
  const last = safeI === activeSteps.length - 1;

  // Signing date should be the day they declare — refresh stale saved dates
  // (e.g. draft prepared weeks earlier still showing 16/11/2026).
  useEffect(() => {
    if (step !== "finish" && step !== "preview") return;
    const today = todayIsoLocal();
    setDraft((d) => {
      if (d.declarationDate.trim() === today) return d;
      return emptySa100Draft({ ...d, declarationDate: today });
    });
  }, [step]);

  function clearFieldError(key: string) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  /** Validate work-step required boxes; scroll + highlight first miss. */
  function validateWorkStep(currentStep: WizardStepId): string | null {
    const missing: Record<string, true> = {};
    const messages: string[] = [];
    let firstId: string | null = null;

    if (currentStep === "employment" && draft.hasEmployment) {
      draft.employments.forEach((e, idx) => {
        if (!e.payeRef.trim()) {
          const id = `sa102-paye-ref-${idx}`;
          missing[id] = true;
          messages.push(
            `Employment ${idx + 1}: enter the PAYE tax reference (box 4).`,
          );
          if (!firstId) firstId = id;
        }
        if (!e.employerName.trim()) {
          const id = `sa102-employer-${idx}`;
          missing[id] = true;
          messages.push(
            `Employment ${idx + 1}: enter the employer’s name (box 5).`,
          );
          if (!firstId) firstId = id;
        }
      });
    }

    if (currentStep === "self_employment" && draft.hasSelfEmployment) {
      if (!draft.seDescription.trim()) {
        missing["sa103-nature"] = true;
        messages.push(
          "Self-employment: enter the description of business / nature of trade (box 2).",
        );
        if (!firstId) firstId = "sa103-nature";
      }
      if (!draft.seBusinessName.trim()) {
        missing["sa103-business-name"] = true;
        messages.push(
          "Self-employment: enter the business name (box 1).",
        );
        if (!firstId) firstId = "sa103-business-name";
      }
    }

    if (currentStep === "uk_property" && draft.hasUkProperty) {
      if (!(draft.propRents > 0) && !(draft.propOtherIncome > 0)) {
        missing["sa105-rents"] = true;
        messages.push(
          "UK property: enter rents and other income from land and property (box 20) or other property income.",
        );
        if (!firstId) firstId = "sa105-rents";
      }
    }

    if (!draft.utr?.replace(/\s/g, "").trim()) {
      missing["sa100-utr"] = true;
      messages.push("Enter the personal UTR before continuing.");
      if (!firstId) firstId = "sa100-utr";
    }
    if (!draft.nino?.replace(/\s/g, "").trim()) {
      missing["sa100-nino"] = true;
      messages.push("Enter the NINO before continuing.");
      if (!firstId) firstId = "sa100-nino";
    }

    setFieldErrors(missing);
    if (firstId) {
      requestAnimationFrame(() => {
        const el = document.getElementById(firstId!);
        if (!el) return;
        const details = el.closest("details");
        if (details && !details.open) details.open = true;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    return messages.length ? messages.join(" ") : null;
  }

  function persistDraft(opts?: {
    advance?: boolean;
    message?: string;
    /** Build SA100/SA302 PDFs (slow) — only for explicit Save / final steps. */
    withPdfs?: boolean;
  }) {
    setError(null);
    setOk(null);
    if (
      opts?.advance &&
      (step === "employment" ||
        step === "self_employment" ||
        step === "uk_property")
    ) {
      const workErr = validateWorkStep(step);
      if (workErr) {
        setError(workErr);
        return;
      }
    }
    if (opts?.advance && step === "finish") {
      const missing: Record<string, true> = {};
      const labels: string[] = [];
      let firstId: string | null = null;
      if (!draft.declarationDate.trim()) {
        missing["sa100-declaration-date"] = true;
        labels.push("Date");
        if (!firstId) firstId = "sa100-declaration-date";
      }
      if (!draft.declarationAccepted) {
        missing["sa100-declaration-accepted"] = true;
        labels.push("declaration");
        if (!firstId) firstId = "sa100-declaration-accepted";
      }
      if (labels.length) {
        setFieldErrors(missing);
        setError(`Confirm ${labels.join(" and ")} before continuing.`);
        document
          .getElementById(firstId ?? "sa100-declaration")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      setFieldErrors({});
    }
    const nextStep = opts?.advance
      ? Math.min(activeSteps.length - 1, safeI + 1)
      : safeI;
    const toSave = emptySa100Draft({
      ...draft,
      wizardStep: nextStep,
      declarationDate: draft.declarationDate.trim() || todayIsoLocal(),
    });
    // Move to the next step immediately; desk save runs without blocking UI.
    if (opts?.advance) {
      setDraft(toSave);
      setI(nextStep);
      setFieldErrors({});
      setOk(opts.message ?? "Progress saved.");
      if (readOnly) return;
      void saveSa100Draft({
        clientId,
        draft: toSave,
        taxpayerId,
        amendmentIndex,
        skipPdfs: true,
      })
        .then((saved) => setReturnId(saved.id))
        .catch((e) =>
          setError(e instanceof Error ? e.message : "Save failed"),
        );
      return;
    }
    if (readOnly) return;
    setBusyKind("save");
    start(async () => {
      try {
        const saved = await saveSa100Draft({
          clientId,
          draft: toSave,
          taxpayerId,
          amendmentIndex,
          skipPdfs: !opts?.withPdfs,
        });
        setReturnId(saved.id);
        setDraft(toSave);
        setFieldErrors({});
        setOk(opts?.message ?? "Draft saved — SA100 & SA302 updated.");
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Save failed");
      } finally {
        setBusyKind(null);
      }
    });
  }

  useEffect(() => {
    warmFraudHeaders();
  }, []);

  useEffect(() => {
    // Always land at the top of the SA wizard when changing steps.
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const filing = document.getElementById("sa-tax-return");
    filing?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [i]);

  return (
    <div
      ref={topRef}
      id="sa100-wizard"
      className="grid scroll-mt-24 items-start gap-4 lg:grid-cols-[1fr_240px]"
    >
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
              SA100 · {taxYear} · step {safeI + 1}/{activeSteps.length}
            </p>
            <h2 className="display mt-1 text-xl text-ink sm:text-2xl">
              {step === "pages" && "What makes up your return (TR2)"}
              {step === "employment" && "Employment (SA102)"}
              {step === "self_employment" && "Self-employment (SA103F)"}
              {step === "uk_property" && "UK property (SA105)"}
              {step === "income" && "Interest, dividends & pensions (TR3)"}
              {step === "reliefs" && "Reliefs & charges (TR4–TR5)"}
              {step === "finish" && "Declaration (TR7–TR8)"}
              {step === "preview" && "Review & submit"}
            </h2>
          </div>
          {safeI > 0 ? (
            <button
              type="button"
              onClick={() => setI(Math.max(0, safeI - 1))}
              className="btn btn-secondary shrink-0 px-3 py-1.5 text-xs"
            >
              ← Back
            </button>
          ) : null}
        </div>

        <div className="mt-4 space-y-3">
          {step === "pages" && (
            <div data-tour="sa-income-types" className="space-y-3">
              <p className="rounded-lg border border-line bg-sand/40 px-3 py-2 text-sm text-ink-soft">
                SA100 pack will include:{" "}
                <span className="font-semibold text-ink">
                  SA100
                  {packSupplements.length
                    ? ` + ${packSupplements.join(", ")}`
                    : " only"}
                </span>
                {" "}
                Other supplements stay off unless you tick the matching income
                below
              </p>
              <YN
                label="1. Employment"
                value={draft.hasEmployment}
                onChange={(hasEmployment) =>
                  patch({
                    hasEmployment,
                    employmentCount: hasEmployment
                      ? Math.max(1, draft.employmentCount || 1)
                      : 0,
                    employments:
                      hasEmployment && !draft.employments.length
                        ? [employmentRowSchema.parse({})]
                        : draft.employments,
                  })
                }
              />
              <YN
                label="2. Self-employment"
                value={draft.hasSelfEmployment}
                onChange={(hasSelfEmployment) =>
                  patch({
                    hasSelfEmployment,
                    selfEmploymentCount: hasSelfEmployment ? 1 : 0,
                  })
                }
              />
              <YN
                label="3. Partnership"
                value={draft.hasPartnership}
                onChange={(hasPartnership) => patch({ hasPartnership })}
              />
              <YN
                label="4. UK property"
                value={draft.hasUkProperty}
                onChange={(hasUkProperty) => patch({ hasUkProperty })}
              />
              <YN
                label="5. Foreign"
                value={draft.hasForeign}
                onChange={(hasForeign) => patch({ hasForeign })}
              />
              <YN
                label="6. Trusts"
                value={draft.hasTrusts}
                onChange={(hasTrusts) => patch({ hasTrusts })}
              />
              <YN
                label="7. Capital gains"
                value={draft.hasCapitalGains}
                onChange={(hasCapitalGains) => patch({ hasCapitalGains })}
              />
              <YN
                label="8. Residence / remittance / domicile"
                value={draft.hasResidenceFig}
                onChange={(hasResidenceFig) => patch({ hasResidenceFig })}
              />
              <YN
                label="9. Additional information pages"
                value={draft.hasAdditionalInfoPages}
                onChange={(hasAdditionalInfoPages) =>
                  patch({ hasAdditionalInfoPages })
                }
              />
            </div>
          )}

          {step === "employment" && (
            <div className="space-y-4">
              {draft.hasEmployment && (
                <>
                  {draft.employments.map((e, idx) => {
                    const setEmp = (patchRow: Partial<typeof e>) => {
                      const employments = [...draft.employments];
                      employments[idx] = { ...e, ...patchRow };
                      patch({ employments });
                    };
                    const handleP60File = async (file: File | null) => {
                      if (!file) return;
                      const isPdf =
                        file.type === "application/pdf" ||
                        file.name.toLowerCase().endsWith(".pdf");
                      if (!isPdf) return;
                      setP60BusyIdx(idx);
                      try {
                        const extracted = await extractStatementInBrowser(file);
                        const parsed = parseP60P45Text(extracted.text);
                        const nextRow: Partial<typeof e> = {};
                        if (parsed.pay !== undefined) nextRow.pay = parsed.pay;
                        if (parsed.taxTakenOff !== undefined) {
                          nextRow.taxTakenOff = parsed.taxTakenOff;
                        }
                        if (parsed.payeRef) nextRow.payeRef = parsed.payeRef;
                        if (parsed.employerName) {
                          nextRow.employerName = parsed.employerName;
                        }
                        const employments = [...draft.employments];
                        employments[idx] = { ...e, ...nextRow };
                        const draftPatch: Partial<Sa100Draft> = { employments };
                        if (parsed.studentLoan !== undefined) {
                          draftPatch.studentLoanNotification = true;
                          draftPatch.studentLoanDeducted = parsed.studentLoan;
                        }
                        if (parsed.postgradLoan !== undefined) {
                          draftPatch.studentLoanNotification = true;
                          draftPatch.postgraduateLoanDeducted =
                            parsed.postgradLoan;
                        }
                        patch(draftPatch);
                        const docLabel =
                          parsed.documentType === "unknown"
                            ? "PDF"
                            : parsed.documentType;
                        try {
                          const fd = new FormData();
                          fd.set("clientId", clientId);
                          fd.set(
                            "category",
                            taxpayerId
                              ? saBookCategory(taxpayerId, "p60")
                              : "p60",
                          );
                          fd.set("file", file);
                          await uploadClientDocument(fd);
                          router.refresh();
                        } catch {
                          // Keep scanned fields populated even if storage upload fails.
                        }
                        setP60SummaryByIdx((prev) => ({
                          ...prev,
                          [idx]: parsed.matchedFields.length
                            ? `${docLabel} scanned & saved · ${parsed.matchedFields.join(" · ")}`
                            : `${docLabel} scanned & saved · please review fields below`,
                        }));
                      } catch {
                        // Desk UI rule: stay quiet on failure without red error banners.
                      } finally {
                        setP60BusyIdx(null);
                      }
                    };
                    return (
                      <Section
                        key={idx}
                        title={`Employment ${idx + 1} (SA102)`}
                        defaultOpen
                      >
                        <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-2">
                          {p60SummaryByIdx[idx] ? (
                            <span className="mr-auto rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900">
                              {p60SummaryByIdx[idx]}
                            </span>
                          ) : null}
                          {!readOnly && draft.employments.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const employments = draft.employments.filter(
                                  (_, i) => i !== idx,
                                );
                                patch({ employments });
                                setP60SummaryByIdx({});
                              }}
                              className="inline-flex shrink-0 items-center rounded-md border border-line px-2.5 py-1.5 text-xs font-medium text-ink-soft transition hover:border-ink/30 hover:text-ink"
                            >
                              Remove
                            </button>
                          ) : null}
                          {!readOnly ? (
                            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-sea px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sea-deep">
                              <input
                                type="file"
                                accept="application/pdf,.pdf"
                                disabled={p60BusyIdx === idx}
                                className="sr-only"
                                onChange={(ev) => {
                                  const f = ev.target.files?.[0] ?? null;
                                  ev.target.value = "";
                                  void handleP60File(f);
                                }}
                              />
                              {p60BusyIdx === idx
                                ? "Scanning PDF…"
                                : "Upload P60/P45"}
                            </label>
                          ) : null}
                        </div>
                      <SubHead>Pay, tax &amp; employer</SubHead>
                      <L label="Pay from this employment (P45/P60)" box="1">
                        <Money value={e.pay} onChange={(pay) => setEmp({ pay })} />
                      </L>
                      <L
                        label="Payrolled benefits in box 1 affecting student loan"
                        box="1.1"
                      >
                        <Money
                          value={e.payrolledBenefitsStudentLoan}
                          onChange={(payrolledBenefitsStudentLoan) =>
                            setEmp({ payrolledBenefitsStudentLoan })
                          }
                        />
                      </L>
                      <L label="UK tax taken off pay in box 1" box="2">
                        <Money
                          value={e.taxTakenOff}
                          onChange={(taxTakenOff) => setEmp({ taxTakenOff })}
                        />
                      </L>
                      <L label="Tips and other payments not on your P60" box="3">
                        <Money
                          value={e.tips}
                          onChange={(tips) => setEmp({ tips })}
                        />
                      </L>
                      <L
                        label="PAYE tax reference of your employer"
                        box="4"
                        required
                        invalid={Boolean(fieldErrors[`sa102-paye-ref-${idx}`])}
                        fieldId={`sa102-paye-ref-${idx}`}
                      >
                        <TextInput
                          value={e.payeRef}
                          placeholder="123/AB45678"
                          invalid={Boolean(fieldErrors[`sa102-paye-ref-${idx}`])}
                          onChange={(payeRef) => {
                            clearFieldError(`sa102-paye-ref-${idx}`);
                            setEmp({ payeRef });
                          }}
                        />
                      </L>
                      <L
                        label="Your employer’s name"
                        box="5"
                        required
                        invalid={Boolean(fieldErrors[`sa102-employer-${idx}`])}
                        fieldId={`sa102-employer-${idx}`}
                      >
                        <TextInput
                          value={e.employerName}
                          invalid={Boolean(fieldErrors[`sa102-employer-${idx}`])}
                          onChange={(employerName) => {
                            clearFieldError(`sa102-employer-${idx}`);
                            setEmp({ employerName });
                          }}
                        />
                      </L>

                      <SubHead>Director &amp; close company</SubHead>
                      <div className="sm:col-span-2">
                        <YN
                          label="6 · Were you a director of this company?"
                          value={e.wasDirector}
                          onChange={(wasDirector) => setEmp({ wasDirector })}
                        />
                      </div>
                      {e.wasDirector && (
                        <>
                          <L
                            label="Date directorship ceased (if before 6 Apr 2026)"
                            box="6.1"
                          >
                            <UkDateField
                              className="input"
                              value={e.directorCeasedDate}
                              onChange={(directorCeasedDate) =>
                                setEmp({ directorCeasedDate })}
                            />
                          </L>
                          <div className="sm:col-span-2">
                            <YN
                              label="7 · Was this company a close company?"
                              value={e.wasCloseCompany}
                              onChange={(wasCloseCompany) =>
                                setEmp({ wasCloseCompany })
                              }
                            />
                          </div>
                          {e.wasCloseCompany && (
                            <>
                              <L label="Name of this close company" box="7.1">
                                <TextInput
                                  value={e.closeCompanyName}
                                  onChange={(closeCompanyName) =>
                                    setEmp({ closeCompanyName })
                                  }
                                />
                              </L>
                              <L label="Registration number" box="7.2">
                                <TextInput
                                  value={e.closeCompanyNumber}
                                  onChange={(closeCompanyNumber) =>
                                    setEmp({ closeCompanyNumber })
                                  }
                                />
                              </L>
                              <L
                                label="Dividends received from this close company"
                                box="7.3"
                              >
                                <Money
                                  value={e.closeCompanyDividends}
                                  onChange={(closeCompanyDividends) =>
                                    setEmp({ closeCompanyDividends })
                                  }
                                />
                              </L>
                              <L label="Percentage shareholding" box="7.4">
                                <Money
                                  value={e.closeCompanySharePct}
                                  onChange={(closeCompanySharePct) =>
                                    setEmp({ closeCompanySharePct })
                                  }
                                />
                              </L>
                            </>
                          )}
                        </>
                      )}
                      <div className="sm:col-span-2">
                        <YN
                          label="8 · Income from inside off-payroll working engagements?"
                          value={e.offPayroll}
                          onChange={(offPayroll) => setEmp({ offPayroll })}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <Section title="Benefits from employment (P11D) · boxes 9–16">
                          <L label="Company cars and vans" box="9">
                            <Money
                              value={e.benefitCars}
                              onChange={(benefitCars) => setEmp({ benefitCars })}
                            />
                          </L>
                          <L label="Fuel for company cars and vans" box="10">
                            <Money
                              value={e.benefitFuel}
                              onChange={(benefitFuel) => setEmp({ benefitFuel })}
                            />
                          </L>
                          <L label="Private medical and dental insurance" box="11">
                            <Money
                              value={e.benefitMedical}
                              onChange={(benefitMedical) =>
                                setEmp({ benefitMedical })
                              }
                            />
                          </L>
                          <L
                            label="Vouchers, credit cards and excess mileage allowance"
                            box="12"
                          >
                            <Money
                              value={e.benefitVouchers}
                              onChange={(benefitVouchers) =>
                                setEmp({ benefitVouchers })
                              }
                            />
                          </L>
                          <L
                            label="Goods and other assets provided by your employer"
                            box="13"
                          >
                            <Money
                              value={e.benefitGoods}
                              onChange={(benefitGoods) => setEmp({ benefitGoods })}
                            />
                          </L>
                          <L label="Accommodation provided by your employer" box="14">
                            <Money
                              value={e.benefitAccommodation}
                              onChange={(benefitAccommodation) =>
                                setEmp({ benefitAccommodation })
                              }
                            />
                          </L>
                          <L
                            label="Other benefits (incl. interest-free / low interest loans)"
                            box="15"
                          >
                            <Money
                              value={e.benefitOther}
                              onChange={(benefitOther) => setEmp({ benefitOther })}
                            />
                          </L>
                          <L
                            label="Expenses payments received and balancing charges"
                            box="16"
                          >
                            <Money
                              value={e.benefitExpensesPayments}
                              onChange={(benefitExpensesPayments) =>
                                setEmp({ benefitExpensesPayments })
                              }
                            />
                          </L>
                        </Section>
                      </div>

                      <div className="sm:col-span-2">
                        <Section title="Employment expenses · boxes 17–20">
                          <L label="Business travel and subsistence expenses" box="17">
                            <Money
                              value={e.expenseTravel}
                              onChange={(expenseTravel) =>
                                setEmp({ expenseTravel })
                              }
                            />
                          </L>
                          <L label="Fixed deductions for expenses" box="18">
                            <Money
                              value={e.expenseFixed}
                              onChange={(expenseFixed) => setEmp({ expenseFixed })}
                            />
                          </L>
                          <L label="Professional fees and subscriptions" box="19">
                            <Money
                              value={e.expenseProfessional}
                              onChange={(expenseProfessional) =>
                                setEmp({ expenseProfessional })
                              }
                            />
                          </L>
                          <L label="Other expenses and capital allowances" box="20">
                            <Money
                              value={e.expenseOther}
                              onChange={(expenseOther) => setEmp({ expenseOther })}
                            />
                          </L>
                        </Section>
                      </div>
                    </Section>
                  );
                })}
                  {!readOnly ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          patch({
                            employments: [
                              ...draft.employments,
                              employmentRowSchema.parse({}),
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-sea/30 bg-white px-3 py-1.5 text-xs font-semibold text-sea transition hover:border-sea hover:bg-sea/5"
                      >
                        + Add another employment
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}

          {step === "self_employment" && (
            <div className="space-y-4">
              {draft.hasSelfEmployment && (
                <Section title="Self-employment full (SA103F)" defaultOpen>
                  {bankUploadHref ? (
                    <div
                      data-tour="sa-pull-bank"
                      className="sm:col-span-2 flex justify-end"
                    >
                      <a
                        href={bankUploadHref}
                        className="inline-flex shrink-0 items-center rounded-md bg-sea px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sea-deep"
                      >
                        Pull values from bank →
                      </a>
                    </div>
                  ) : null}
                  <SubHead>Business details</SubHead>
                  <L
                    label="Business name"
                    box="1"
                    required
                    invalid={Boolean(fieldErrors["sa103-business-name"])}
                    fieldId="sa103-business-name"
                  >
                    <TextInput
                      value={draft.seBusinessName}
                      invalid={Boolean(fieldErrors["sa103-business-name"])}
                      onChange={(seBusinessName) => {
                        clearFieldError("sa103-business-name");
                        patch({ seBusinessName });
                      }}
                    />
                  </L>
                  <L
                    label="Description of business / nature of trade"
                    box="2"
                    required
                    invalid={Boolean(fieldErrors["sa103-nature"])}
                    fieldId="sa103-nature"
                  >
                    <TextInput
                      value={draft.seDescription}
                      invalid={Boolean(fieldErrors["sa103-nature"])}
                      onChange={(seDescription) => {
                        clearFieldError("sa103-nature");
                        clearFieldError("sa103-nature-confirm");
                        patch({ seDescription });
                        setNatureConfirmed(Boolean(seDescription.trim()));
                      }}
                    />
                  </L>
                  {draft.seDescription.trim() ? (
                    <p
                      id="sa103-nature-confirm"
                      className="sm:col-span-2 flex items-start gap-2 text-sm text-ink-soft"
                      aria-live="polite"
                    >
                      <span
                        className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border border-line bg-sand text-[10px] font-bold text-sea"
                        aria-hidden
                      >
                        ✓
                      </span>
                      <span>
                        Nature of business recorded for this return
                        {yearMeta ? ` (${yearMeta.label})` : ""}.
                      </span>
                    </p>
                  ) : null}
                  <div className="sm:col-span-2 space-y-1.5">
                    <p className="label mb-0 text-xs leading-snug">
                      Business address
                    </p>
                    <AddressFields
                      value={draft.seBusinessAddress}
                      onChange={(seBusinessAddress) =>
                        patch({ seBusinessAddress })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <YN
                      label={
                        yearMeta
                          ? `6 · Did this business start after 5 April ${yearMeta.label.slice(0, 4)}?`
                          : "6 · Did this business start after 5 April of this tax year?"
                      }
                      value={draft.seStartedAfter}
                      onChange={(seStartedAfter) => patch({ seStartedAfter })}
                    />
                  </div>
                  {draft.seStartedAfter && (
                    <L label="Date business started" box="6">
                      <UkDateField
                        className="input"
                        value={draft.seStartDate}
                        onChange={(seStartDate) => patch({ seStartDate })}
                      />
                    </L>
                  )}
                  <div className="sm:col-span-2">
                    <YN
                      label={
                        yearMeta
                          ? `7 · Did this business cease after 5 April ${yearMeta.label.slice(0, 4)} but before 6 April ${Number(yearMeta.label.slice(0, 4)) + 1}?`
                          : "7 · Did this business cease during this tax year?"
                      }
                      value={draft.seCeased}
                      onChange={(seCeased) => patch({ seCeased })}
                    />
                  </div>
                  {draft.seCeased && (
                    <L label="Date business ceased" box="7">
                      <UkDateField
                        className="input"
                        value={draft.seCeaseDate}
                        onChange={(seCeaseDate) => patch({ seCeaseDate })}
                      />
                    </L>
                  )}
                  <L label="Date your books or accounts start" box="8">
                    <UkDateField
                      className="input"
                      value={draft.seBooksFrom}
                      onChange={(seBooksFrom) => patch({ seBooksFrom })}
                    />
                  </L>
                  <L label="Date your books or accounts are made up to" box="9">
                    <UkDateField
                      className="input"
                      value={draft.seBooksTo}
                      onChange={(seBooksTo) => patch({ seBooksTo })}
                    />
                  </L>
                  <div className="sm:col-span-2">
                    <YN
                      label="Cash basis?"
                      value={draft.seCashBasis}
                      onChange={(seCashBasis) => patch({ seCashBasis })}
                    />
                  </div>

                  <SubHead>Business income</SubHead>
                  <L label="Your turnover" box="15">
                    <Money
                      value={draft.seTurnover}
                      onChange={(seTurnover) => patch({ seTurnover })}
                    />
                  </L>
                  <L label="Any other business income" box="16">
                    <Money
                      value={draft.seOtherBusinessIncome}
                      onChange={(seOtherBusinessIncome) =>
                        patch({ seOtherBusinessIncome })
                      }
                    />
                  </L>
                  <L label="Trading income allowance" box="16.1">
                    <Money
                      value={draft.seTradingAllowance}
                      onChange={(seTradingAllowance) =>
                        patch({ seTradingAllowance })
                      }
                    />
                  </L>

                  <SubHead>Allowable expenses</SubHead>
                  {SE_EXPENSE_LINES.map((line) => (
                    <ExpenseLine
                      key={line.key}
                      box={line.box}
                      label={line.label}
                      value={draft[line.key]}
                      disallowable={draft[line.disKey]}
                      onChange={(n) => {
                        setDraft((d) => {
                          const next = emptySa100Draft({
                            ...d,
                            [line.key]: n,
                          });
                          const broken = seExpensesBreakdownTotal(next);
                          return emptySa100Draft({
                            ...next,
                            seExpenses: broken > 0 ? broken : next.seExpenses,
                            seDisallowableTotal:
                              seDisallowableBreakdownTotal(next),
                          });
                        });
                      }}
                      onDisallowableChange={(n) => {
                        setDraft((d) => {
                          const next = emptySa100Draft({
                            ...d,
                            [line.disKey]: n,
                          });
                          return emptySa100Draft({
                            ...next,
                            seDisallowableTotal:
                              seDisallowableBreakdownTotal(next),
                          });
                        });
                      }}
                    />
                  ))}
                  <L label="Total expenses" box="31">
                    <Money
                      value={
                        seExpensesBreakdownTotal(draft) > 0
                          ? seExpensesBreakdownTotal(draft)
                          : draft.seExpenses
                      }
                      onChange={(seExpenses) => {
                        if (seExpensesBreakdownTotal(draft) > 0) return;
                        patch({ seExpenses });
                      }}
                      readOnly={seExpensesBreakdownTotal(draft) > 0}
                    />
                  </L>
                  <L label="Total disallowable expenses" box="46">
                    <Money
                      value={seDisallowableBreakdownTotal(draft)}
                      readOnly
                    />
                  </L>

                  <SubHead>Capital allowances (boxes 49–57)</SubHead>
                  <L label="Annual Investment Allowance" box="49">
                    <Money
                      value={draft.seAia}
                      onChange={(seAia) => patch({ seAia })}
                    />
                  </L>
                  <L
                    label="Capital allowances at 18% (incl. lower CO₂ cars)"
                    box="50"
                  >
                    <Money
                      value={draft.seCa18}
                      onChange={(seCa18) => patch({ seCa18 })}
                    />
                  </L>
                  <L
                    label="Capital allowances at 6% (incl. higher CO₂ cars)"
                    box="51"
                  >
                    <Money
                      value={draft.seCa6}
                      onChange={(seCa6) => patch({ seCa6 })}
                    />
                  </L>
                  <L label="Zero-emission goods vehicle allowance" box="52">
                    <Money
                      value={draft.seZeroEmissionGoods}
                      onChange={(seZeroEmissionGoods) =>
                        patch({ seZeroEmissionGoods })
                      }
                    />
                  </L>
                  <L label="Zero-emission car allowance" box="52.1">
                    <Money
                      value={draft.seZeroEmissionCar}
                      onChange={(seZeroEmissionCar) =>
                        patch({ seZeroEmissionCar })
                      }
                    />
                  </L>
                  <L label="Structures and Buildings Allowance" box="53">
                    <Money
                      value={draft.seSba}
                      onChange={(seSba) => patch({ seSba })}
                    />
                  </L>
                  <L
                    label="Freeport / Investment Zones SBA"
                    box="53.1"
                  >
                    <Money
                      value={draft.seFreeportSba}
                      onChange={(seFreeportSba) => patch({ seFreeportSba })}
                    />
                  </L>
                  <L label="Electric charge-point allowance" box="54">
                    <Money
                      value={draft.seElectricCharge}
                      onChange={(seElectricCharge) =>
                        patch({ seElectricCharge })
                      }
                    />
                  </L>
                  <L label="100% and other enhanced capital allowances" box="55">
                    <Money
                      value={draft.seEnhancedCa}
                      onChange={(seEnhancedCa) => patch({ seEnhancedCa })}
                    />
                  </L>
                  <L
                    label="Allowances on sale or cessation of business use"
                    box="56"
                  >
                    <Money
                      value={draft.seDisposalAllowances}
                      onChange={(seDisposalAllowances) =>
                        patch({ seDisposalAllowances })
                      }
                    />
                  </L>
                  <L
                    label="Total capital allowances (or enter total only here)"
                    box="57"
                  >
                    <Money
                      value={draft.seCapitalAllowances}
                      onChange={(seCapitalAllowances) =>
                        patch({ seCapitalAllowances })
                      }
                    />
                  </L>
                  <L label="Balancing charges" box="59">
                    <Money
                      value={draft.seBalancingCharges}
                      onChange={(seBalancingCharges) =>
                        patch({ seBalancingCharges })
                      }
                    />
                  </L>
                  <L label="Goods and services for your own use" box="60">
                    <Money
                      value={draft.seGoodsOwnUse}
                      onChange={(seGoodsOwnUse) => patch({ seGoodsOwnUse })}
                    />
                  </L>

                  <SubHead>Tax taken off &amp; CIS</SubHead>
                  <L label="Tax taken off trading income" box="tax">
                    <Money
                      value={draft.seTaxTakenOff}
                      onChange={(seTaxTakenOff) => patch({ seTaxTakenOff })}
                    />
                  </L>
                  <L label="CIS deductions suffered" box="CIS">
                    <Money
                      value={draft.seCisDeductions}
                      onChange={(seCisDeductions) =>
                        patch({ seCisDeductions })
                      }
                    />
                  </L>
                  <div className="sm:col-span-2">
                    <YN
                      label="Exempt from Class 4 NICs?"
                      value={draft.seClass4Exempt}
                      onChange={(seClass4Exempt) => patch({ seClass4Exempt })}
                    />
                  </div>
                  <L
                    label="Any other information (SA103F)"
                    className="sm:col-span-2"
                  >
                    <textarea
                      className="input min-h-20"
                      value={draft.seAnyOtherInformation}
                      onChange={(e) =>
                        patch({ seAnyOtherInformation: e.target.value })
                      }
                    />
                  </L>
                </Section>
              )}
            </div>
          )}

          {step === "uk_property" && (
            <div className="space-y-4">
              {draft.hasUkProperty && (
                <Section title="UK property (SA105)" defaultOpen>
                  {bankUploadHref ? (
                    <div
                      data-tour="sa-pull-bank"
                      className="sm:col-span-2 flex justify-end"
                    >
                      <a
                        href={bankUploadHref}
                        className="inline-flex shrink-0 items-center rounded-md bg-sea px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sea-deep"
                      >
                        Pull values from bank →
                      </a>
                    </div>
                  ) : null}
                  <SubHead>Property details</SubHead>
                  <L label="Number of properties rented out" box="1">
                    <Money
                      value={draft.propPropertyCount}
                      onChange={(propPropertyCount) =>
                        patch({ propPropertyCount })
                      }
                    />
                  </L>
                  <div className="sm:col-span-2">
                    <YN
                      label="3 · Income from property let jointly?"
                      value={draft.propJointLet}
                      onChange={(propJointLet) => patch({ propJointLet })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <YN
                      label="4 · Claiming Rent a Room relief (rents ≤ £7,500 / £3,750 joint)?"
                      value={draft.propRentARoom}
                      onChange={(propRentARoom) => patch({ propRentARoom })}
                    />
                  </div>

                  <SubHead>Property income</SubHead>
                  <L
                    label="Total rents and other income from property"
                    box="20"
                    required
                    invalid={Boolean(fieldErrors["sa105-rents"])}
                    fieldId="sa105-rents"
                  >
                    <Money
                      value={draft.propRents}
                      onChange={(propRents) => {
                        clearFieldError("sa105-rents");
                        patch({ propRents });
                      }}
                    />
                  </L>
                  <L label="Property income allowance" box="20.1">
                    <Money
                      value={draft.propIncomeAllowance}
                      onChange={(propIncomeAllowance) =>
                        patch({ propIncomeAllowance })
                      }
                    />
                  </L>
                  <div className="sm:col-span-2">
                    <YN
                      label="20.2 · Traditional accounting (not cash basis)?"
                      value={draft.propTraditionalAccounting}
                      onChange={(propTraditionalAccounting) =>
                        patch({ propTraditionalAccounting })
                      }
                    />
                  </div>
                  <L label="Tax taken off any income in box 20" box="21">
                    <Money
                      value={draft.propTaxTakenOff}
                      onChange={(propTaxTakenOff) =>
                        patch({ propTaxTakenOff })
                      }
                    />
                  </L>
                  <L label="Premiums for the grant of a lease" box="22">
                    <Money
                      value={draft.propLeasePremiums}
                      onChange={(propLeasePremiums) =>
                        patch({ propLeasePremiums })
                      }
                    />
                  </L>
                  <L label="Reverse premiums and inducements" box="23">
                    <Money
                      value={draft.propReversePremiums}
                      onChange={(propReversePremiums) =>
                        patch({ propReversePremiums })
                      }
                    />
                  </L>
                  <L label="Other property income (if any)">
                    <Money
                      value={draft.propOtherIncome}
                      onChange={(propOtherIncome) =>
                        patch({ propOtherIncome })
                      }
                    />
                  </L>

                  <SubHead>
                    Property expenses (24–29) — or total only in box 29 if income
                    under £90,000
                  </SubHead>
                  <L label="Rent, rates, insurance and ground rents" box="24">
                    <Money
                      value={draft.propRentRatesInsurance}
                      onChange={(propRentRatesInsurance) =>
                        patch({ propRentRatesInsurance })
                      }
                    />
                  </L>
                  <L label="Property repairs and maintenance" box="25">
                    <Money
                      value={draft.propRepairs}
                      onChange={(propRepairs) => patch({ propRepairs })}
                    />
                  </L>
                  <L label="Non-residential property finance costs" box="26">
                    <Money
                      value={draft.propNonResFinance}
                      onChange={(propNonResFinance) =>
                        patch({ propNonResFinance })
                      }
                    />
                  </L>
                  <L
                    label="Legal, management and other professional fees"
                    box="27"
                  >
                    <Money
                      value={draft.propLegalFees}
                      onChange={(propLegalFees) => patch({ propLegalFees })}
                    />
                  </L>
                  <L label="Costs of services provided, including wages" box="28">
                    <Money
                      value={draft.propServices}
                      onChange={(propServices) => patch({ propServices })}
                    />
                  </L>
                  <L label="Other allowable property expenses" box="29">
                    <Money
                      value={draft.propOtherExpensesDetail}
                      onChange={(propOtherExpensesDetail) =>
                        patch({ propOtherExpensesDetail })
                      }
                    />
                  </L>
                  <L label="Total expenses (or enter total only here)">
                    <Money
                      value={draft.propExpenses}
                      onChange={(propExpenses) => patch({ propExpenses })}
                    />
                  </L>

                  <SubHead>Adjustments &amp; capital allowances</SubHead>
                  <L label="Private use adjustment" box="30">
                    <Money
                      value={draft.propPrivateUse}
                      onChange={(propPrivateUse) => patch({ propPrivateUse })}
                    />
                  </L>
                  <L label="Balancing charges" box="31">
                    <Money
                      value={draft.propBalancingCharges}
                      onChange={(propBalancingCharges) =>
                        patch({ propBalancingCharges })
                      }
                    />
                  </L>
                  <L label="Annual Investment Allowance" box="32">
                    <Money
                      value={draft.propAia}
                      onChange={(propAia) => patch({ propAia })}
                    />
                  </L>
                  <L label="Structures and Buildings Allowance" box="33">
                    <Money
                      value={draft.propSba}
                      onChange={(propSba) => patch({ propSba })}
                    />
                  </L>
                  <L label="Electric charge-point allowance" box="33.1">
                    <Money
                      value={draft.propElectricCharge}
                      onChange={(propElectricCharge) =>
                        patch({ propElectricCharge })
                      }
                    />
                  </L>
                  <L label="Freeport / Investment Zones SBA" box="33.2">
                    <Money
                      value={draft.propFreeportSba}
                      onChange={(propFreeportSba) =>
                        patch({ propFreeportSba })
                      }
                    />
                  </L>
                  <L label="Zero-emission car allowance" box="34.1">
                    <Money
                      value={draft.propZeroEmissionCar}
                      onChange={(propZeroEmissionCar) =>
                        patch({ propZeroEmissionCar })
                      }
                    />
                  </L>
                  <L label="All other capital allowances" box="35">
                    <Money
                      value={draft.propOtherCapitalAllowances}
                      onChange={(propOtherCapitalAllowances) =>
                        patch({ propOtherCapitalAllowances })
                      }
                    />
                  </L>
                  <L
                    label="Costs of replacing domestic items (residential)"
                    box="36"
                  >
                    <Money
                      value={draft.propReplaceDomesticItems}
                      onChange={(propReplaceDomesticItems) =>
                        patch({ propReplaceDomesticItems })
                      }
                    />
                  </L>
                  <L label="Rent a Room exempt amount" box="37">
                    <Money
                      value={draft.propRentARoomExempt}
                      onChange={(propRentARoomExempt) =>
                        patch({ propRentARoomExempt })
                      }
                    />
                  </L>

                  <SubHead>Residential finance costs (tax reduction)</SubHead>
                  <L label="Residential property finance costs" box="44">
                    <Money
                      value={draft.propFinanceCosts}
                      onChange={(propFinanceCosts) =>
                        patch({ propFinanceCosts })
                      }
                    />
                  </L>
                  <L
                    label="Unused residential finance costs brought forward"
                    box="45"
                  >
                    <Money
                      value={draft.propFinanceCostsBroughtForward}
                      onChange={(propFinanceCostsBroughtForward) =>
                        patch({ propFinanceCostsBroughtForward })
                      }
                    />
                  </L>
                </Section>
              )}
            </div>
          )}

          {step === "income" && (
            <div className="space-y-4">
              <Section title="UK interest & dividends (TR3 boxes 1–7)">
                {bankUploadHref ? (
                  <div
                    data-tour="sa-pull-bank"
                    className="sm:col-span-2 flex justify-end"
                  >
                    <a
                      href={bankUploadHref}
                      className="inline-flex shrink-0 items-center rounded-md bg-sea px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sea-deep"
                    >
                      Pull values from bank →
                    </a>
                  </div>
                ) : null}
                <L
                  label="Taxed UK interest – the net amount after tax taken off"
                  box="1"
                >
                  <Money
                    value={draft.interestTaxedUk}
                    onChange={(interestTaxedUk) => patch({ interestTaxedUk })}
                  />
                </L>
                <L
                  label="Untaxed UK interest – amounts which have not had tax taken off"
                  box="2"
                >
                  <Money
                    value={draft.interestUntaxedUk}
                    onChange={(interestUntaxedUk) =>
                      patch({ interestUntaxedUk })
                    }
                  />
                </L>
                <L
                  label="Untaxed foreign interest (up to £2,000)"
                  box="3"
                >
                  <Money
                    value={draft.interestUntaxedForeign}
                    onChange={(interestUntaxedForeign) =>
                      patch({ interestUntaxedForeign })
                    }
                  />
                </L>
                <L label="Dividends from UK companies – amount received" box="4">
                  <Money
                    value={draft.dividendsUk}
                    onChange={(dividendsUk) => patch({ dividendsUk })}
                  />
                </L>
                <L label="Other dividends – amount received" box="5">
                  <Money
                    value={draft.dividendsOther}
                    onChange={(dividendsOther) => patch({ dividendsOther })}
                  />
                </L>
                <L
                  label="Foreign dividends (up to £500) – sterling after foreign tax"
                  box="6"
                >
                  <Money
                    value={draft.dividendsForeign}
                    onChange={(dividendsForeign) =>
                      patch({ dividendsForeign })
                    }
                  />
                </L>
                <L
                  label="Tax taken off foreign dividends – sterling equivalent"
                  box="7"
                >
                  <Money
                    value={draft.dividendsForeignTax}
                    onChange={(dividendsForeignTax) =>
                      patch({ dividendsForeignTax })
                    }
                  />
                </L>
              </Section>
              <Section title="UK pensions & state benefits (TR3 boxes 8–16)">
                <L
                  label="State Pension – amount entitled to receive in the year"
                  box="8"
                >
                  <Money
                    value={draft.statePension}
                    onChange={(statePension) => patch({ statePension })}
                  />
                </L>
                <L label="State Pension lump sum – gross amount" box="9">
                  <Money
                    value={draft.statePensionLumpSum}
                    onChange={(statePensionLumpSum) =>
                      patch({ statePensionLumpSum })
                    }
                  />
                </L>
                <L label="Tax taken off box 9" box="10">
                  <Money
                    value={draft.statePensionLumpSumTax}
                    onChange={(statePensionLumpSumTax) =>
                      patch({ statePensionLumpSumTax })
                    }
                  />
                </L>
                <L
                  label="Pensions (other than State Pension), retirement annuities and taxable lump sums – gross"
                  box="11"
                >
                  <Money
                    value={draft.otherPensions}
                    onChange={(otherPensions) => patch({ otherPensions })}
                  />
                </L>
                <L label="Tax taken off box 11" box="12">
                  <Money
                    value={draft.otherPensionsTax}
                    onChange={(otherPensionsTax) =>
                      patch({ otherPensionsTax })
                    }
                  />
                </L>
                <L
                  label="Taxable Incapacity Benefit and contribution-based ESA"
                  box="13"
                >
                  <Money
                    value={draft.incapacityEsa}
                    onChange={(incapacityEsa) => patch({ incapacityEsa })}
                  />
                </L>
                <L label="Tax taken off Incapacity Benefit in box 13" box="14">
                  <Money
                    value={draft.incapacityTax}
                    onChange={(incapacityTax) => patch({ incapacityTax })}
                  />
                </L>
                <L label="Jobseeker’s Allowance" box="15">
                  <Money
                    value={draft.jobseekersAllowance}
                    onChange={(jobseekersAllowance) =>
                      patch({ jobseekersAllowance })
                    }
                  />
                </L>
                <L
                  label="Total of any other taxable State Pensions and benefits"
                  box="16"
                >
                  <Money
                    value={draft.otherStateBenefits}
                    onChange={(otherStateBenefits) =>
                      patch({ otherStateBenefits })
                    }
                  />
                </L>
              </Section>
              <Section title="Other UK income (TR3 boxes 17–21)">
                <L
                  label="Other taxable income – before expenses and tax taken off"
                  box="17"
                >
                  <Money
                    value={draft.otherTaxableIncome}
                    onChange={(otherTaxableIncome) =>
                      patch({ otherTaxableIncome })
                    }
                  />
                </L>
                <L label="Total amount of allowable expenses" box="18">
                  <Money
                    value={draft.otherIncomeExpenses}
                    onChange={(otherIncomeExpenses) =>
                      patch({ otherIncomeExpenses })
                    }
                  />
                </L>
                <L label="Any tax taken off box 17" box="19">
                  <Money
                    value={draft.otherIncomeTax}
                    onChange={(otherIncomeTax) => patch({ otherIncomeTax })}
                  />
                </L>
                <L label="Benefit from pre-owned assets" box="20">
                  <Money
                    value={draft.preOwnedAssets}
                    onChange={(preOwnedAssets) => patch({ preOwnedAssets })}
                  />
                </L>
                <L
                  label="Description of income in boxes 17 and 20"
                  box="21"
                  className="sm:col-span-2"
                >
                  <input
                    className="input"
                    value={draft.otherIncomeDescription}
                    onChange={(e) =>
                      patch({ otherIncomeDescription: e.target.value })
                    }
                  />
                </L>
              </Section>
            </div>
          )}

          {step === "reliefs" && (
            <div className="space-y-4">
              <Section title="Pension contributions (TR4.1–4)">
                <L label="Payments with relief at source" box="TR4.1">
                  <Money
                    value={draft.pensionReliefAtSource}
                    onChange={(pensionReliefAtSource) =>
                      patch({ pensionReliefAtSource })
                    }
                  />
                </L>
                <L label="One-off payments in box 1" box="TR4.1.1">
                  <Money
                    value={draft.pensionOneOff}
                    onChange={(pensionOneOff) => patch({ pensionOneOff })}
                  />
                </L>
                <L label="Retirement annuity contract" box="TR4.2">
                  <Money
                    value={draft.retirementAnnuity}
                    onChange={(retirementAnnuity) =>
                      patch({ retirementAnnuity })
                    }
                  />
                </L>
                <L label="Employer scheme not deducted from pay" box="TR4.3">
                  <Money
                    value={draft.employerPensionNotDeducted}
                    onChange={(employerPensionNotDeducted) =>
                      patch({ employerPensionNotDeducted })
                    }
                  />
                </L>
                <L label="Overseas pension scheme" box="TR4.4">
                  <Money
                    value={draft.overseasPension}
                    onChange={(overseasPension) => patch({ overseasPension })}
                  />
                </L>
              </Section>
              <Section title="Charitable giving (TR4.5–10)">
                <L label="Gift Aid payments" box="TR4.5">
                  <Money
                    value={draft.giftAid}
                    onChange={(giftAid) => patch({ giftAid })}
                  />
                </L>
                <L label="One-off Gift Aid in box 5" box="TR4.6">
                  <Money
                    value={draft.giftAidOneOff}
                    onChange={(giftAidOneOff) => patch({ giftAidOneOff })}
                  />
                </L>
                <L label="Gift Aid carried back" box="TR4.7">
                  <Money
                    value={draft.giftAidCarryBack}
                    onChange={(giftAidCarryBack) =>
                      patch({ giftAidCarryBack })
                    }
                  />
                </L>
                <L label="Gift Aid treated as this year" box="TR4.8">
                  <Money
                    value={draft.giftAidTreatAsThisYear}
                    onChange={(giftAidTreatAsThisYear) =>
                      patch({ giftAidTreatAsThisYear })
                    }
                  />
                </L>
                <L label="Shares gifted to charity" box="TR4.9">
                  <Money
                    value={draft.sharesToCharity}
                    onChange={(sharesToCharity) => patch({ sharesToCharity })}
                  />
                </L>
                <L label="Land / buildings gifted to charity" box="TR4.10">
                  <Money
                    value={draft.landToCharity}
                    onChange={(landToCharity) => patch({ landToCharity })}
                  />
                </L>
              </Section>
              <Section title="Student loan & Child Benefit (TR5)">
                <L label="Student loan plan">
                  <select
                    className="input"
                    value={draft.studentLoanPlan}
                    onChange={(e) =>
                      patch({
                        studentLoanPlan: e.target
                          .value as Sa100Draft["studentLoanPlan"],
                      })
                    }
                  >
                    <option value="none">None</option>
                    <option value="plan1">Plan 1</option>
                    <option value="plan2">Plan 2</option>
                    <option value="plan4">Plan 4</option>
                    <option value="plan5">Plan 5</option>
                  </select>
                </L>
                <L label="Student Loan deducted by employer" box="TR5.2">
                  <Money
                    value={draft.studentLoanDeducted}
                    onChange={(studentLoanDeducted) =>
                      patch({ studentLoanDeducted })
                    }
                  />
                </L>
                <L label="Postgraduate Loan deducted" box="TR5.3">
                  <Money
                    value={draft.postgraduateLoanDeducted}
                    onChange={(postgraduateLoanDeducted) =>
                      patch({ postgraduateLoanDeducted })
                    }
                  />
                </L>
                <L label="Child Benefit received" box="TR5">
                  <Money
                    value={draft.childBenefitAmount}
                    onChange={(childBenefitAmount) =>
                      patch({ childBenefitAmount })
                    }
                  />
                </L>
                <L label="Number of children">
                  <input
                    className="input placeholder:text-ink-soft/50"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={
                      draft.childBenefitChildren
                        ? String(draft.childBenefitChildren)
                        : ""
                    }
                    onChange={(e) =>
                      patch({
                        childBenefitChildren:
                          Number(e.target.value.replace(/\D/g, "")) || 0,
                      })
                    }
                  />
                </L>
              </Section>
              <details className="group rounded-xl border border-line bg-white open:shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold uppercase tracking-[0.08em] text-sea marker:content-none [&::-webkit-details-marker]:hidden">
                  <span>Allowances</span>
                  <span className="text-xs font-semibold normal-case tracking-normal text-ink-soft group-open:hidden">
                    Add details
                  </span>
                  <span className="hidden text-xs font-semibold normal-case tracking-normal text-ink-soft group-open:inline">
                    Hide
                  </span>
                </summary>
                <div className="space-y-3 border-t border-line px-4 py-3">
                  <YN
                    label="Blind Person’s Allowance"
                    value={draft.blindPerson}
                    onChange={(blindPerson) => patch({ blindPerson })}
                  />
                  <YN
                    label="Transfer Marriage Allowance out"
                    value={draft.marriageTransferOut}
                    onChange={(marriageTransferOut) =>
                      patch({ marriageTransferOut })
                    }
                  />
                  <YN
                    label="Receive Marriage Allowance"
                    value={draft.marriageReceive}
                    onChange={(marriageReceive) => patch({ marriageReceive })}
                  />
                </div>
              </details>
            </div>
          )}

          {step === "finish" && (
            <div id="sa100-declaration" className="space-y-3">
              <L label="Any other information" box="TR7.19">
                <textarea
                  className="input min-h-24"
                  value={draft.anyOtherInformation}
                  onChange={(e) =>
                    patch({ anyOtherInformation: e.target.value })
                  }
                />
              </L>
              <L label="Your name" box="TR8.22">
                <input
                  className="input"
                  value={draft.declarationName}
                  onChange={(e) =>
                    patch({ declarationName: e.target.value })
                  }
                />
              </L>
              <L
                label="Date"
                required
                invalid={Boolean(fieldErrors["sa100-declaration-date"])}
                fieldId="sa100-declaration-date"
              >
                <UkDateField
                  className={`input ${
                    fieldErrors["sa100-declaration-date"]
                      ? "border-red-500 ring-2 ring-red-400/50"
                      : ""
                  }`}
                  required
                  value={draft.declarationDate}
                  onChange={(iso) => {
                    clearFieldError("sa100-declaration-date");
                    patch({ declarationDate: iso });
                  }}
                />
              </L>
              <YN
                label="I declare this return is correct and complete *"
                value={draft.declarationAccepted}
                invalid={Boolean(fieldErrors["sa100-declaration-accepted"])}
                fieldId="sa100-declaration-accepted"
                onChange={(declarationAccepted) => {
                  if (declarationAccepted) {
                    clearFieldError("sa100-declaration-accepted");
                  }
                  patch({ declarationAccepted });
                }}
              />
            </div>
          )}

          {step === "preview" && (
            <div className="space-y-4">
              <p className="text-sm text-ink-soft">
                Check the SA100 pack and SA302 below, then submit to HMRC with
                the client’s Government Gateway credentials.
              </p>
              {!draft.declarationAccepted ? (
                <div className="space-y-3">
                  <YN
                    label="I declare this return is correct and complete"
                    value={draft.declarationAccepted}
                    onChange={(declarationAccepted) =>
                      patch({ declarationAccepted })
                    }
                  />
                  {!draft.declarationName.trim() ? (
                    <L label="Your name" box="TR8.22">
                      <input
                        className="input"
                        value={draft.declarationName}
                        onChange={(e) =>
                          patch({ declarationName: e.target.value })
                        }
                      />
                    </L>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm font-semibold text-ok">
                  Declaration accepted
                  {draft.declarationName.trim()
                    ? ` · ${draft.declarationName.trim()}`
                    : ""}
                  .
                </p>
              )}

              <GatewayCredentialsFields
                clientId={clientId}
                ggUserId={ggUserId}
                ggPassword={ggPassword}
                onUserIdChange={setGgUserId}
                onPasswordChange={setGgPassword}
                rememberPassword={rememberPassword}
                onRememberPasswordChange={setRememberPassword}
                hasSavedPassword={hasSavedPassword}
                onHasSavedPasswordChange={setHasSavedPassword}
                live
                hint=""
              />
            </div>
          )}

        </div>

        <FormErrorBanner
          error={error}
          title={
            error && /enter |confirm |box \d/i.test(error)
              ? "Missing information"
              : undefined
          }
        />
        {ok && <p className="mt-3 text-sm font-semibold text-ok">{ok}</p>}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={i === 0 || pending}
            onClick={() => setI((x) => Math.max(0, x - 1))}
          >
            Back
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={pending}
            onClick={() =>
              persistDraft({
                withPdfs: true,
                message: "Draft saved — SA100 & SA302 updated.",
              })
            }
          >
            {busyKind === "save" ? "Saving…" : "Save draft"}
          </button>
          {!last ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                // Fast step save — PDFs only on Save draft / submit.
                persistDraft({
                  advance: true,
                  message: "Progress saved.",
                });
              }}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                pending ||
                !draft.declarationAccepted ||
                !draft.declarationDate.trim() ||
                !gatewayCredentialsReady(
                  ggUserId,
                  ggPassword,
                  hasSavedPassword,
                )
              }
              onClick={() => {
                setError(null);
                if (!draft.declarationAccepted || !draft.declarationDate.trim()) {
                  setError("Confirm Date and declaration before submitting.");
                  return;
                }
                if (
                  !gatewayCredentialsReady(
                    ggUserId,
                    ggPassword,
                    hasSavedPassword,
                  )
                ) {
                  setError(
                    "Enter Government Gateway User ID and password for live submit.",
                  );
                  return;
                }
                if (readOnly) return;
                setBusyKind("submit");
                start(async () => {
                  try {
                    // PDFs already exist from "Return prepared" — skip rebuild so
                    // submit reaches HMRC before the serverless timeout.
                    const saved = await saveSa100Draft({
                      clientId,
                      draft,
                      taxpayerId,
                      amendmentIndex,
                      skipPdfs: true,
                    });
                    setReturnId(saved.id);
                    const res = await submitSa100Return({
                      clientId,
                      draft,
                      taxpayerId,
                      fraudMetadata: gatherFraudMetadata(),
                      live: true,
                      demo: false,
                      senderId: ggUserId.replace(/\s+/g, "") || undefined,
                      senderPassword: ggPassword.trim() || undefined,
                      useSavedPassword:
                        hasSavedPassword && !ggPassword.trim(),
                      rememberPassword,
                    });
                    setReturnId(res.id);
                    if (rememberPassword && ggPassword.trim()) {
                      setHasSavedPassword(true);
                      setRememberPassword(false);
                    }
                    setGgPassword("");
                    setOk(
                      `Submitted to HMRC · Submission number ${res.correlationId}`,
                    );
                    // Drop ?year= so the desk shows the locked year card, not an empty wizard.
                    const url = new URL(window.location.href);
                    url.searchParams.delete("year");
                    url.searchParams.delete("ar");
                    router.replace(url.pathname + url.search);
                    router.refresh();
                  } catch (e) {
                    const raw =
                      e instanceof Error ? e.message : "Submit failed";
                    setError(raw);
                    setSubmitFailureNote(plainWordsSubmitIssue(raw));
                  } finally {
                    setBusyKind(null);
                  }
                });
              }}
            >
              {busyKind === "submit" ? "Submitting…" : "Submit"}
            </button>
          )}
        </div>

        {returnId ? (
          <div className="mt-4">
            <SaReturnDocuments
              clientId={clientId}
              returnId={returnId}
              taxYear={draft.taxYear || taxYear}
              personName={clientName}
              defaultEmail={contactEmail}
            />
          </div>
        ) : null}
      </div>

      <aside className="panel sticky top-24 h-fit p-4">
        <h3 className="display text-lg">Tax estimate</h3>
        <p className="display mt-2 text-2xl text-ink">
          {calc.amountDue > 0
            ? gbp(calc.amountDue)
            : calc.refundDue > 0
              ? gbp(calc.refundDue)
              : gbp(0)}
        </p>
        <p className="text-xs text-ink-soft">
          {calc.amountDue > 0
            ? "balancing payment"
            : calc.refundDue > 0
              ? "refund"
              : "balanced"}{" "}
          · {clientName}
        </p>
        <dl className="mt-3 space-y-1.5 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-ink-soft">Income</dt>
            <dd className="font-semibold tabular-nums">{gbp(calc.totalIncome)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-soft">Personal allowance</dt>
            <dd className="font-semibold tabular-nums">
              {gbp(calc.personalAllowance)}
            </dd>
          </div>
          {calc.employmentIncome > 0 || calc.employmentIncomeTax > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">PAYE tax</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.employmentIncomeTax)}
              </dd>
            </div>
          ) : null}
          {calc.selfEmploymentProfit > 0 || calc.selfEmploymentIncomeTax > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">Self-employment tax</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.selfEmploymentIncomeTax)}
              </dd>
            </div>
          ) : null}
          {calc.propertyProfit > 0 || calc.propertyIncomeTax > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">Rental income tax</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.propertyIncomeTax)}
              </dd>
            </div>
          ) : null}
          {calc.dividendIncome > 0 || calc.dividendIncomeTax > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">Dividend tax</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.dividendIncomeTax)}
              </dd>
            </div>
          ) : null}
          {calc.savingsIncome > 0 && calc.savingsIncomeTax > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">Savings tax</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.savingsIncomeTax)}
              </dd>
            </div>
          ) : null}
          {calc.otherIncomeTax > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">Other / pension tax</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.otherIncomeTax)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <dt className="text-ink-soft">Income Tax (total)</dt>
            <dd className="font-semibold tabular-nums">{gbp(calc.incomeTax)}</dd>
          </div>
          {calc.selfEmploymentProfit > 0 || calc.class4Nic > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-soft">Class 4 NIC</dt>
              <dd className="font-semibold tabular-nums">
                {gbp(calc.class4Nic)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <dt className="text-ink-soft">Paid already</dt>
            <dd className="font-semibold tabular-nums">{gbp(calc.taxDeducted)}</dd>
          </div>
          {calc.paymentsOnAccountEach > 0 ? (
            <>
              <div className="mt-2 border-t border-line pt-2" />
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">
                  Due 31 Jan {poaYears.janYear}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {gbp(calc.amountDue + calc.paymentsOnAccountEach)}
                </dd>
              </div>
              <p className="text-[11px] leading-snug text-ink-soft">
                Balancing {gbp(calc.amountDue)} + 1st payment on account{" "}
                {gbp(calc.paymentsOnAccountEach)}
              </p>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">
                  Due 31 July {poaYears.julyYear}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {gbp(calc.paymentsOnAccountEach)}
                </dd>
              </div>
              <p className="text-[11px] leading-snug text-ink-soft">
                2nd payment on account (next year)
              </p>
            </>
          ) : null}
        </dl>
      </aside>
      {submitFailureNote && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="sa100-submit-failed-title"
              className="fixed inset-0 z-[9500] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
              onClick={() => setSubmitFailureNote(null)}
            >
              <div
                className="w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <h3
                  id="sa100-submit-failed-title"
                  className="font-display text-lg font-semibold text-ink"
                >
                  Submission did not go through
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  {submitFailureNote}
                </p>
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    className="btn btn-primary text-sm"
                    onClick={() => setSubmitFailureNote(null)}
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function plainWordsSubmitIssue(raw: string): string {
  const s = raw.toLowerCase();
  if (
    s.includes("authentication") ||
    s.includes("1046") ||
    s.includes("credentials") ||
    s.includes("password") ||
    s.includes("sender id") ||
    s.includes("gateway") ||
    s.includes("unauthori") ||
    s.includes("401")
  ) {
    return "HMRC could not sign you in with those Government Gateway details. Please check your 12-digit User ID and password and try again.";
  }
  if (s.includes("utr") || s.includes("unique taxpayer")) {
    return "HMRC could not match the Personal UTR on this return. Please check the 10-digit Personal UTR in the taxpayer details and try again.";
  }
  if (s.includes("nino") || s.includes("national insurance")) {
    return "HMRC could not match the National Insurance number on this return. Please check it and try again.";
  }
  if (
    s.includes("duplicate") ||
    s.includes("already") ||
    s.includes("3001")
  ) {
    return "HMRC reports that a return for this tax year has already been received. If you need to make a change, file an amendment instead.";
  }
  if (
    s.includes("timeout") ||
    s.includes("timed out") ||
    s.includes("503") ||
    s.includes("502") ||
    s.includes("504") ||
    s.includes("network") ||
    s.includes("unavailable") ||
    s.includes("busy")
  ) {
    return "HMRC's filing service is temporarily busy or unavailable. Your draft is saved — please wait a few minutes and try submitting again.";
  }
  if (
    s.includes("4065") ||
    s.includes("business") ||
    s.includes("schema") ||
    s.includes("invalid") ||
    s.includes("missing")
  ) {
    return "HMRC could not accept one or more details on this return. Please review your Personal UTR, National Insurance number, and PAYE references, then try again.";
  }
  return "Your return could not be submitted to HMRC right now. Please double-check your Government Gateway User ID, password, and return details, then try again.";
}
