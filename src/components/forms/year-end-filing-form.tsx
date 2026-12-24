"use client";

import { getYearEndAccountsDraftFromBank } from "@/server/actions/bank";
import { UkDateField } from "@/components/forms/uk-date-field";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { prepareCt600, submitCt600, getCt600SubmitInfo, downloadCt600Draft } from "@/server/actions/ct600";
import { previewChAccountsHtml } from "@/server/actions/accounts-preview";
import { money } from "@/lib/format";
import { authEntryHref } from "@/lib/auth-return";
import { CT600_PHASES } from "@/lib/hmrc/filing-guides";
import { AccountsPdfScrollViewer } from "@/components/forms/accounts-pdf-scroll-viewer";
import {
  TrialBalanceUpload,
  type Ct600TbFigures,
} from "@/components/forms/trial-balance-upload";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { EmailToClientButton } from "@/components/forms/email-to-client-button";
import { FilingConfirmation } from "@/components/filing-confirmation";
import {
  GatewayCredentialsFields,
  gatewayCredentialsReady,
} from "@/components/forms/gateway-credentials-fields";
import { getPracticeCompanyAuthCode } from "@/server/actions/clients";
import { fetchPriorYearComparatives } from "@/server/actions/accounts-comparatives";
import {
  comparativesHaveFigures,
  type PriorYearComparatives,
} from "@/lib/accounting-periods";
import { computeTaxChargePence } from "@/server/hmrc/ct600/tax-charge";
import { AbbrInfo } from "@/components/desk/abbr-info";

export type YearEndFilingMode = "ct600" | "accounts" | "both";

type DraftDownloadFile = {
  filename: string;
  mimeType: string;
  base64: string;
};

function saveDownloadFiles(files: DraftDownloadFile[]) {
  for (const file of files) {
    const bin = atob(file.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: file.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}

type CompanySummary = {
  name: string;
  companyNumber: string | null;
  registeredOffice: string | null;
  companyStatus: string | null;
  sicCodes: string[];
  directors: string[];
  incorporatedOn?: string | null;
  accountsNextDue?: string | null;
};

export type LastFiledAccounts = {
  description: string;
  filedOn: string | null;
  madeUpTo: string | null;
  pages: number | null;
  registerUrl: string;
  companyFilingHistoryUrl: string;
  /** Companies House Document API preview via our authenticated proxy */
  chPreviewUrl?: string | null;
  /** Local uploaded accounts PDF/image if available */
  localPreviewUrl?: string | null;
  localFilename?: string | null;
};

type Props = {
  /** Practice client — required for CT600 prepare/submit */
  clientId?: string | null;
  contactEmail?: string | null;
  initialMode: YearEndFilingMode;
  company: CompanySummary;
  defaultPeriodEnd?: string | null;
  defaultPeriodStart?: string | null;
  accountsCheckoutHref: string;
  lastFiledAccounts?: LastFiledAccounts | null;
  /** Prior-year figures from the accounts pack / CT600 / last filed CH accounts */
  priorYearComparatives?: PriorYearComparatives | null;
  priorYearSource?: "saved" | "ct600" | "companies_house" | "none";
  priorYearMadeUpTo?: string | null;
  /** Sign-in URL when CT600 is selected without a practice client */
  signInHref?: string;
  /** Path to return to after sign-in (preferred over parsing signInHref) */
  postSignInPath?: string;
  /** Persist Enter Details fields in localStorage under this key */
  persistKey?: string;
  /** Hide filing-mode cards (mode already chosen upstream) */
  lockFilingMode?: boolean;
  /** Notify parent when Enter Details / Review / Submit phase changes */
  onPhaseChange?: (phase: number) => void;
  /** Called instead of navigating to accounts checkout when accounts path is ready */
  onContinueToPayment?: (info: {
    periodStart: string;
    periodEnd: string;
    companyType: string;
  }) => void;
};

const COMPANY_TYPES = [
  {
    id: "trading",
    title: "Trading Company",
    blurb: "Active trade or business income",
  },
  {
    id: "dormant",
    title: "Dormant Company",
    blurb: "No significant accounting transactions",
  },
] as const;

const FILING_MODES = [
  {
    id: "ct600" as const,
    title: "CT600 only",
    blurb: "Corporation Tax return to HMRC",
  },
  {
    id: "accounts" as const,
    title: "Accounts only",
    blurb: "Annual accounts to Companies House",
  },
  {
    id: "both" as const,
    title: "CT600 and Accounts",
    blurb: "File tax return and accounts together",
  },
];

type PlKey =
  | "turnover"
  | "interestIncome"
  | "costOfMaterials"
  | "staffCosts"
  | "depreciation"
  | "otherCharges"
  | "corporationTax";

type BsKey =
  | "fixedAssets"
  | "totalCurrentAssets"
  | "creditorsWithinOneYear"
  | "corporationTaxPayable"
  | "creditorsAfterOneYear"
  | "shareCapital"
  | "retainedEarnings";

type YearPl = Record<PlKey, string>;
type YearBs = Record<BsKey, string>;

const BLANK_PL: YearPl = {
  turnover: "",
  interestIncome: "",
  costOfMaterials: "",
  staffCosts: "",
  depreciation: "",
  otherCharges: "",
  corporationTax: "",
};

const BLANK_BS: YearBs = {
  fixedAssets: "",
  totalCurrentAssets: "",
  creditorsWithinOneYear: "",
  corporationTaxPayable: "",
  creditorsAfterOneYear: "",
  shareCapital: "",
  retainedEarnings: "",
};

const ZERO_PL: YearPl = {
  turnover: "0",
  interestIncome: "0",
  costOfMaterials: "0",
  staffCosts: "0",
  depreciation: "0",
  otherCharges: "0",
  corporationTax: "0",
};

const ZERO_BS: YearBs = {
  fixedAssets: "0",
  totalCurrentAssets: "0",
  creditorsWithinOneYear: "0",
  corporationTaxPayable: "0",
  creditorsAfterOneYear: "0",
  shareCapital: "0",
  retainedEarnings: "0",
};

/** Dormant defaults — £1 share capital for HMRC iXBRL attachment when BS is hidden */
const DORMANT_BS: YearBs = {
  ...ZERO_BS,
  shareCapital: "1",
};

function num(v: string) {
  if (!v.trim()) return 0;
  const n = Number.parseFloat(v.replace(/,/g, "").replace(/[()]/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function fmtDisplay(n: number, brackets?: boolean, blankWhenZero?: boolean) {
  if (blankWhenZero && n === 0) return brackets ? "()" : "";
  const abs = Math.abs(n);
  const s = abs.toLocaleString("en-GB", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  if (brackets || n < 0) return `(${s})`;
  return s;
}

function fmtPounds(n: number) {
  return Math.abs(n).toFixed(2);
}

function penceToInput(n: number) {
  return (n / 100).toFixed(2);
}

function figuresToPlBs(f: Ct600TbFigures): { pl: YearPl; bs: YearBs } {
  const cash = Number(f.cashAtBankPence);
  const debtors = Number(f.debtorsPence);
  const ct = Number(f.corporationTaxPence ?? 0);
  return {
    pl: {
      ...BLANK_PL,
      turnover: penceToInput(Number(f.turnoverPence)),
      interestIncome: penceToInput(Number(f.otherIncomePence)),
      costOfMaterials: penceToInput(Number(f.costOfSalesPence)),
      otherCharges: penceToInput(Number(f.administrativeExpensesPence)),
      corporationTax: ct ? penceToInput(ct) : "",
    },
    bs: {
      ...BLANK_BS,
      fixedAssets: penceToInput(Number(f.tangibleAssetsPence)),
      totalCurrentAssets: penceToInput(cash + debtors),
      // Micro BS face: unpaid CT sits inside creditors within one year — not a separate line.
      creditorsWithinOneYear: penceToInput(Number(f.creditorsPence) + ct),
      corporationTaxPayable: "",
      shareCapital: penceToInput(Number(f.calledUpShareCapitalPence)),
      retainedEarnings: penceToInput(Number(f.profitAndLossAccountPence)),
    },
  };
}

function penceField(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "";
  return penceToInput(n);
}

function comparativesToPlBs(c: PriorYearComparatives): { pl: YearPl; bs: YearBs } {
  const currentAssets =
    (c.cashAtBankPence ?? 0) + (c.otherDebtorsPence ?? 0);
  return {
    pl: {
      ...BLANK_PL,
      turnover: penceField(c.turnoverPence),
      costOfMaterials: penceField(c.costOfSalesPence),
      otherCharges: penceField(c.adminExpensesPence),
      corporationTax: penceField(c.taxationPence),
    },
    bs: {
      ...BLANK_BS,
      fixedAssets: penceField(c.fixedAssetsPence),
      totalCurrentAssets:
        c.cashAtBankPence != null || c.otherDebtorsPence != null
          ? penceToInput(currentAssets)
          : "",
      creditorsWithinOneYear: penceField(c.creditorsWithinOneYearPence),
      creditorsAfterOneYear: penceField(c.creditorsAfterOneYearPence),
      shareCapital: penceField(c.shareCapitalPence),
      retainedEarnings: penceField(c.profitAndLossReservePence),
    },
  };
}

function yearHasAnyFigures(year: YearPl | YearBs) {
  return Object.values(year).some((v) => {
    const s = String(v).trim();
    if (!s) return false;
    // Treat 0 / 0.00 / (0.00) as blank so CH bring-forward can replace them.
    const n = Number.parseFloat(s.replace(/[(),\s]/g, ""));
    if (Number.isFinite(n) && n === 0) return false;
    return true;
  });
}

function formatPeriodLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function yearToLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Current year";
  const d = new Date(`${iso}T12:00:00Z`);
  return `Year to ${d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

function shiftYear(iso: string, delta: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + delta);
  return d.toISOString().slice(0, 10);
}

function defaultPeriodStart(periodEnd?: string | null) {
  if (!periodEnd || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) {
    return "2025-04-01";
  }
  const end = new Date(`${periodEnd}T12:00:00Z`);
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  start.setUTCDate(start.getUTCDate() + 1);
  return start.toISOString().slice(0, 10);
}

function daysBetween(start: string, end: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return 0;
  }
  const a = new Date(`${start}T12:00:00Z`).getTime();
  const b = new Date(`${end}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000) + 1;
}

function derivePl(year: YearPl) {
  const turnover = num(year.turnover);
  const interestIncome = num(year.interestIncome);
  const totalIncome = turnover + interestIncome;
  const costOfMaterials = num(year.costOfMaterials);
  const staffCosts = num(year.staffCosts);
  const depreciation = num(year.depreciation);
  const otherCharges = num(year.otherCharges);
  const totalExpenses =
    costOfMaterials + staffCosts + depreciation + otherCharges;
  const profitBeforeTax = totalIncome - totalExpenses;
  const entered = String(year.corporationTax ?? "").trim();
  const autoPence =
    profitBeforeTax > 0
      ? computeTaxChargePence(Math.round(profitBeforeTax * 100))
      : 0;
  const corporationTaxAuto = autoPence / 100;
  const corporationTaxIsAuto = !entered && corporationTaxAuto > 0;
  const corporationTax = entered ? num(year.corporationTax) : corporationTaxAuto;
  const profitForYear = profitBeforeTax - corporationTax;
  return {
    turnover,
    interestIncome,
    totalIncome,
    costOfMaterials,
    staffCosts,
    depreciation,
    otherCharges,
    totalExpenses,
    profitBeforeTax,
    corporationTax,
    corporationTaxIsAuto,
    profitForYear,
  };
}

/**
 * FRS 105 micro face: creditors within one year is a single editable figure.
 * Do not invent a separate Corporation tax payable line on the balance sheet.
 * Legacy drafts may still carry corporationTaxPayable — fold it into creditors once.
 */
function mergeLegacyCorporationTaxIntoCreditors(year: YearBs): YearBs {
  const legacyCt = String(year.corporationTaxPayable ?? "").trim();
  if (!legacyCt) return year;
  const total = num(year.creditorsWithinOneYear) + num(year.corporationTaxPayable);
  return {
    ...year,
    creditorsWithinOneYear: total ? fmtPounds(total) : "",
    corporationTaxPayable: "",
  };
}

function deriveBs(year: YearBs) {
  const fixedAssets = num(year.fixedAssets);
  const totalCurrentAssets = num(year.totalCurrentAssets);
  const totalCreditorsWithin =
    num(year.creditorsWithinOneYear) + num(year.corporationTaxPayable);
  const netCurrentAssets = totalCurrentAssets - totalCreditorsWithin;
  const totalAssetsLessCurrent = fixedAssets + netCurrentAssets;
  const creditorsAfter = num(year.creditorsAfterOneYear);
  const netAssets = totalAssetsLessCurrent - creditorsAfter;
  const shareCapital = num(year.shareCapital);
  const retainedEarnings = num(year.retainedEarnings);
  const shareholdersFunds = shareCapital + retainedEarnings;
  return {
    fixedAssets,
    totalCurrentAssets,
    totalCreditorsWithin,
    netCurrentAssets,
    totalAssetsLessCurrent,
    creditorsAfter,
    netAssets,
    shareCapital,
    retainedEarnings,
    shareholdersFunds,
  };
}

export function YearEndFilingForm({
  clientId,
  contactEmail = null,
  initialMode,
  company,
  defaultPeriodEnd,
  defaultPeriodStart: defaultPeriodStartProp,
  accountsCheckoutHref,
  lastFiledAccounts = null,
  priorYearComparatives: priorYearComparativesProp = null,
  priorYearSource: priorYearSourceProp = "none",
  priorYearMadeUpTo: priorYearMadeUpToProp = null,
  signInHref = "/sign-in",
  postSignInPath,
  persistKey,
  lockFilingMode = false,
  onPhaseChange,
  onContinueToPayment,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();
  const [priorYearComparatives, setPriorYearComparatives] = useState(
    priorYearComparativesProp,
  );
  const [priorYearSource, setPriorYearSource] = useState(priorYearSourceProp);
  const [priorYearMadeUpTo, setPriorYearMadeUpTo] = useState(
    priorYearMadeUpToProp,
  );
  const restored = useMemo(() => {
    if (!persistKey || typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem(persistKey);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }, [persistKey]);

  useEffect(() => {
    setPriorYearComparatives(priorYearComparativesProp);
    setPriorYearSource(priorYearSourceProp);
    setPriorYearMadeUpTo(priorYearMadeUpToProp);
  }, [priorYearComparativesProp, priorYearSourceProp, priorYearMadeUpToProp]);

  const [phase, setPhase] = useState(() =>
    typeof restored?.phase === "number" ? (restored.phase as number) : 0,
  );

  const submitSignInHref = useMemo(() => {
    const base =
      postSignInPath ??
      (() => {
        if (!signInHref.includes("next=")) return null;
        try {
          const q = signInHref.split("?")[1] ?? "";
          return new URLSearchParams(q).get("next");
        } catch {
          return null;
        }
      })();
    if (!base) return signInHref;
    return authEntryHref("sign-in", base, { step: "submit", resume: true });
  }, [postSignInPath, signInHref]);

  useEffect(() => {
    if (searchParams.get("step") === "submit") {
      setPhase(2);
    }
  }, [searchParams]);

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);
  const [companyType, setCompanyType] = useState<
    (typeof COMPANY_TYPES)[number]["id"]
  >(() =>
    restored?.companyType === "dormant" || restored?.companyType === "trading"
      ? (restored.companyType as "trading" | "dormant")
      : "trading",
  );
  const [filingMode, setFilingMode] = useState<YearEndFilingMode>(initialMode);
  const [periodStart, setPeriodStart] = useState(() => {
    if (
      lockFilingMode &&
      defaultPeriodStartProp &&
      /^\d{4}-\d{2}-\d{2}$/.test(defaultPeriodStartProp)
    ) {
      return defaultPeriodStartProp;
    }
    if (typeof restored?.periodStart === "string") return restored.periodStart;
    if (
      defaultPeriodStartProp &&
      /^\d{4}-\d{2}-\d{2}$/.test(defaultPeriodStartProp)
    ) {
      return defaultPeriodStartProp;
    }
    return defaultPeriodStart(defaultPeriodEnd);
  });
  const [periodEnd, setPeriodEnd] = useState(() => {
    if (
      lockFilingMode &&
      defaultPeriodEnd &&
      /^\d{4}-\d{2}-\d{2}$/.test(defaultPeriodEnd)
    ) {
      return defaultPeriodEnd;
    }
    if (typeof restored?.periodEnd === "string") return restored.periodEnd;
    return defaultPeriodEnd && /^\d{4}-\d{2}-\d{2}$/.test(defaultPeriodEnd)
      ? defaultPeriodEnd
      : "2026-03-31";
  });
  const [customPeriod, setCustomPeriod] = useState(
    () => (lockFilingMode ? false : Boolean(restored?.customPeriod)),
  );
  const [plCurrent, setPlCurrent] = useState<YearPl>(() =>
    restored?.plCurrent && typeof restored.plCurrent === "object"
      ? { ...BLANK_PL, ...(restored.plCurrent as YearPl) }
      : { ...BLANK_PL },
  );
  const [plPrevious, setPlPrevious] = useState<YearPl>(() => {
    // P&L prior year is not shown — Companies House micro accounts have no P&L tags.
    if (restored?.plPrevious && typeof restored.plPrevious === "object") {
      return { ...BLANK_PL, ...(restored.plPrevious as YearPl) };
    }
    return { ...BLANK_PL };
  });
  const [bsCurrent, setBsCurrent] = useState<YearBs>(() =>
    restored?.bsCurrent && typeof restored.bsCurrent === "object"
      ? mergeLegacyCorporationTaxIntoCreditors({
          ...BLANK_BS,
          ...(restored.bsCurrent as YearBs),
        })
      : { ...BLANK_BS },
  );
  const [bsPrevious, setBsPrevious] = useState<YearBs>(() => {
    if (restored?.bsPrevious && typeof restored.bsPrevious === "object") {
      const fromStore = mergeLegacyCorporationTaxIntoCreditors({
        ...BLANK_BS,
        ...(restored.bsPrevious as YearBs),
      });
      if (yearHasAnyFigures(fromStore)) return fromStore;
    }
    if (priorYearComparatives) return comparativesToPlBs(priorYearComparatives).bs;
    return { ...BLANK_BS };
  });
  const [plOpen, setPlOpen] = useState(false);
  const [bsOpen, setBsOpen] = useState(false);
  const [taxOpen, setTaxOpen] = useState(false);

  // Auto-load prepared Accounts Production figures for the matching accounting period
  // when the CT600 form has not been manually filled yet.
  const syncedAccountsKey = useRef<string | null>(null);
  useEffect(() => {
    if (!clientId || !periodStart || !periodEnd) return;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)
    ) {
      return;
    }
    const key = `${clientId}:${periodStart}:${periodEnd}`;
    if (syncedAccountsKey.current === key) return;
    if (yearHasAnyFigures(plCurrent) || yearHasAnyFigures(bsCurrent)) {
      syncedAccountsKey.current = key;
      return;
    }
    let alive = true;
    syncedAccountsKey.current = key;
    getYearEndAccountsDraftFromBank(clientId, periodStart, periodEnd)
      .then((draft) => {
        if (!alive) return;
        const hasPl =
          draft.turnoverPence !== 0 ||
          draft.costOfSalesPence !== 0 ||
          draft.adminExpensesPence !== 0;
        const hasBs =
          (draft.balanceSheet.fixedAssetsPence ?? 0) !== 0 ||
          (draft.balanceSheet.cashAtBankPence ?? 0) !== 0 ||
          draft.balanceSheet.otherDebtorsPence !== 0 ||
          (draft.balanceSheet.creditorsAfterOneYearPence ?? 0) !== 0 ||
          (draft.balanceSheet.shareCapitalPence ?? 0) !== 0;
        if (!hasPl && !hasBs) return;

        const p = (pence: number | null | undefined) =>
          pence != null && pence !== 0 ? (pence / 100).toFixed(2) : "";

        if (hasPl) {
          const staffPence =
            (draft.note8?.directors_remuneration ?? 0) +
            (draft.note8?.salaries ?? 0);
          const depPence = draft.note8?.depreciation ?? 0;
          const otherPence = Math.max(
            0,
            draft.adminExpensesPence - staffPence - depPence,
          );
          setPlCurrent((prev) =>
            yearHasAnyFigures(prev)
              ? prev
              : {
                  ...prev,
                  turnover: p(draft.turnoverPence),
                  costOfMaterials: p(draft.costOfSalesPence),
                  staffCosts: p(staffPence),
                  depreciation: p(depPence),
                  otherCharges: p(otherPence),
                },
          );
        }

        if (hasBs) {
          const currentAssetsPence =
            (draft.balanceSheet.cashAtBankPence ?? 0) +
            (draft.balanceSheet.otherDebtorsPence ?? 0);
          // Only pull non-CT ledger creditors into Creditors within one year;
          // never auto-fill from P&L CT charge alone.
          const ledgerNonCtCreditors = draft.note2
            ? Math.max(
                0,
                draft.note2.creditorsWithinTotalPence -
                  (draft.note2.creditorsWithin.corporation_tax ?? 0),
              )
            : 0;
          setBsCurrent((prev) =>
            yearHasAnyFigures(prev)
              ? prev
              : {
                  ...prev,
                  fixedAssets: p(draft.balanceSheet.fixedAssetsPence),
                  totalCurrentAssets: p(currentAssetsPence),
                  creditorsWithinOneYear: p(ledgerNonCtCreditors),
                  creditorsAfterOneYear: p(
                    draft.balanceSheet.creditorsAfterOneYearPence,
                  ),
                  shareCapital: p(draft.balanceSheet.shareCapitalPence),
                  retainedEarnings: p(
                    draft.balanceSheet.profitAndLossReservePence,
                  ),
                },
          );
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [clientId, periodStart, periodEnd, plCurrent, bsCurrent]);

  const [additions, setAdditions] = useState("0");
  const [deductions, setDeductions] = useState("0");
  const [capitalAllowances, setCapitalAllowances] = useState("0");
  const [qualifyingDonations, setQualifyingDonations] = useState("0");
  const [lossesBroughtForward, setLossesBroughtForward] = useState("0");

  const directorOptions = company.directors.length
    ? company.directors
    : ["Director"];
  const [directorName, setDirectorName] = useState(directorOptions[0] ?? "");
  const [approvalDate, setApprovalDate] = useState(
    () => new Date().toISOString().slice(0, 10),
  );
  const [avgEmployees, setAvgEmployees] = useState("0");
  const [declarant, setDeclarant] = useState(directorOptions[0] ?? "");
  const [positionStatus, setPositionStatus] = useState("Director");
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(() =>
    typeof restored?.draftId === "string" ? restored.draftId : null,
  );
  const [taxable, setTaxable] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [chPreviewHtml, setChPreviewHtml] = useState<string | null>(null);
  const [chPreviewError, setChPreviewError] = useState<string | null>(null);
  const [chPreviewLoading, setChPreviewLoading] = useState(false);
  const [reviewedPack, setReviewedPack] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [companyAuthCode, setCompanyAuthCode] = useState("");
  const [authFromClient, setAuthFromClient] = useState(false);
  const [authAttempted, setAuthAttempted] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [ggUserId, setGgUserId] = useState("");
  const [ggPassword, setGgPassword] = useState("");
  const [rememberPassword, setRememberPassword] = useState(false);
  const [hasSavedPassword, setHasSavedPassword] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    ok: boolean;
    kind: string;
    title: string;
    subtitle?: string;
    correlationId?: string | null;
    details?: Array<{ label: string; value: string }>;
  } | null>(null);
  const [ctSubmitInfo, setCtSubmitInfo] = useState<{
    env: "sandbox" | "production";
    live: boolean;
    vendorIdConfigured: boolean;
    productName: string;
    hasTestCredentials: boolean;
  } | null>(null);

  useEffect(() => {
    if (!clientId) return;
    void getCt600SubmitInfo()
      .then(setCtSubmitInfo)
      .catch(() => setCtSubmitInfo(null));
  }, [clientId]);

  useEffect(() => {
    let cancelled = false;
    void getPracticeCompanyAuthCode({
      clientId,
      companyNumber: company.companyNumber,
    }).then((code) => {
      if (cancelled || !code) return;
      setCompanyAuthCode(code);
      setAuthFromClient(true);
    });
    return () => {
      cancelled = true;
    };
  }, [clientId, company.companyNumber]);

  const needsCt = filingMode === "ct600" || filingMode === "both";
  const needsAccounts = filingMode === "accounts" || filingMode === "both";
  const isDormant = companyType === "dormant";
  /** P&L only when Corporation Tax is in scope */
  const showPl = needsCt && !isDormant;
  /** Full balance sheet only when filing Companies House accounts */
  const showBalanceSheet = needsAccounts;
  /** Blank computed totals for trading until the user enters figures */
  const blankTotals = !isDormant;

  function applyCompanyType(next: (typeof COMPANY_TYPES)[number]["id"]) {
    setCompanyType(next);
    if (next === "dormant") {
      setPlCurrent({ ...ZERO_PL });
      setPlPrevious({ ...ZERO_PL });
      setBsCurrent({ ...DORMANT_BS });
      setBsPrevious({ ...DORMANT_BS });
    } else {
      setPlCurrent({ ...BLANK_PL });
      setPlPrevious({ ...BLANK_PL });
      setBsCurrent({ ...BLANK_BS });
      if (priorYearComparatives && priorHasFigures) {
        setBsPrevious(comparativesToPlBs(priorYearComparatives).bs);
      } else {
        setBsPrevious({ ...BLANK_BS });
      }
    }
  }
  const periodDays = daysBetween(periodStart, periodEnd);
  const extendedPeriod = periodDays > 365;
  const previousPeriodEnd = shiftYear(periodEnd, -1);
  const priorHasFigures = comparativesHaveFigures(priorYearComparatives);

  // Prior-year column is balance-sheet only (CH micro filings have no P&L figures).
  const showPriorYear = Boolean(
    lastFiledAccounts || priorHasFigures || yearHasAnyFigures(bsPrevious),
  );

  const canFetchPriorYear = Boolean(
    clientId && (company.companyNumber || lastFiledAccounts),
  );

  async function loadAndApplyPriorYearFigures() {
    setError(null);
    let comps = priorYearComparatives;
    let source = priorYearSource;
    let madeUpTo = priorYearMadeUpTo;
    if (!comparativesHaveFigures(comps) && clientId) {
      try {
        const loaded = await fetchPriorYearComparatives({
          clientId,
          companyNumber: company.companyNumber,
          periodEnd,
        });
        setPriorYearComparatives(loaded.comparatives);
        setPriorYearSource(loaded.source);
        setPriorYearMadeUpTo(loaded.madeUpTo);
        comps = loaded.comparatives;
        source = loaded.source;
        madeUpTo = loaded.madeUpTo;
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load last year’s figures from Companies House",
        );
        return;
      }
    }
    if (!comparativesHaveFigures(comps) || !comps) {
      setError(
        "No balance sheet figures found on the last filed Companies House accounts.",
      );
      return;
    }
    setBsPrevious(comparativesToPlBs(comps).bs);
    setBsOpen(true);
    setMessage(
      source === "companies_house"
        ? `Brought forward balance sheet figures from last filed Companies House accounts${madeUpTo ? ` (made up to ${formatPeriodLabel(madeUpTo)})` : ""}.`
        : source === "ct600"
          ? `Brought forward figures from the prior CT600 period${madeUpTo ? ` (${formatPeriodLabel(madeUpTo)})` : ""}.`
          : "Brought forward saved prior-year comparative figures.",
    );
  }

  // Seed prior-year BS when server props already have figures and the column is blank/zeros.
  useEffect(() => {
    if (!priorHasFigures || !priorYearComparatives) return;
    if (yearHasAnyFigures(bsPrevious)) return;
    setBsPrevious(comparativesToPlBs(priorYearComparatives).bs);
  }, [priorHasFigures, priorYearComparatives, bsPrevious]);

  // If SSR did not bring figures, fetch from CH once on mount.
  useEffect(() => {
    if (priorHasFigures || !canFetchPriorYear || !clientId) return;
    if (yearHasAnyFigures(bsPrevious)) return;
    let cancelled = false;
    void fetchPriorYearComparatives({
      clientId,
      companyNumber: company.companyNumber,
      periodEnd,
    })
      .then((loaded) => {
        if (cancelled || !comparativesHaveFigures(loaded.comparatives)) return;
        setPriorYearComparatives(loaded.comparatives);
        setPriorYearSource(loaded.source);
        setPriorYearMadeUpTo(loaded.madeUpTo);
        setBsPrevious(comparativesToPlBs(loaded.comparatives).bs);
      })
      .catch(() => {
        /* button still available */
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot client fetch
  }, [canFetchPriorYear, clientId, company.companyNumber]);

  const plCur = useMemo(() => derivePl(plCurrent), [plCurrent]);
  const plPrev = useMemo(() => derivePl(plPrevious), [plPrevious]);
  const bsCur = useMemo(
    () => deriveBs(bsCurrent),
    [bsCurrent],
  );
  const bsPrev = useMemo(
    () => deriveBs(bsPrevious),
    [bsPrevious],
  );

  const tradingProfitAccounts = plCur.profitBeforeTax;
  const adjustedTrading = Math.max(
    0,
    tradingProfitAccounts +
      num(additions) -
      num(deductions) -
      num(capitalAllowances),
  );
  const afterLosses = Math.max(0, adjustedTrading - num(lossesBroughtForward));
  const afterDonations = Math.max(0, afterLosses - num(qualifyingDonations));

  const balanceMismatch =
    showBalanceSheet &&
    Math.round(bsCur.netAssets) !== Math.round(bsCur.shareholdersFunds);

  // Keep the balance sheet equation true without blocking the user.
  useEffect(() => {
    if (!showBalanceSheet || !balanceMismatch) return;
    const retained = Math.round(bsCur.netAssets) - Math.round(bsCur.shareCapital);
    const next = retained.toFixed(2);
    if (bsCurrent.retainedEarnings === next) return;
    setBsCurrent((p) => ({ ...p, retainedEarnings: next }));
  }, [
    showBalanceSheet,
    balanceMismatch,
    bsCur.netAssets,
    bsCur.shareCapital,
    bsCurrent.retainedEarnings,
  ]);

  function saveProgress(patch?: {
    phase?: number;
    draftId?: string | null;
  }) {
    const at = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    setLastSaved(at);
    if (!persistKey) return;
    const nextPhase = patch?.phase ?? phase;
    const nextDraftId =
      patch && "draftId" in patch ? patch.draftId : draftId;
    try {
      localStorage.setItem(
        persistKey,
        JSON.stringify({
          phase: nextPhase,
          draftId: nextDraftId,
          companyType,
          filingMode,
          periodStart,
          periodEnd,
          customPeriod,
          plCurrent,
          plPrevious,
          bsCurrent,
          bsPrevious,
          directorName,
          approvalDate,
          avgEmployees,
          declarant,
          positionStatus,
          additions,
          deductions,
          capitalAllowances,
          qualifyingDonations,
          lossesBroughtForward,
        }),
      );
    } catch {
      /* ignore */
    }
  }

  async function ensureCtDraft(): Promise<string> {
    if (draftId) return draftId;
    if (!clientId) throw new Error("Client is required for CT600");
    const res = await prepareCt600({
      clientId,
      periodStart,
      periodEnd,
      turnoverPounds: fmtPounds(plCur.turnover),
      costOfSalesPounds: fmtPounds(plCur.costOfMaterials),
      administrativeExpensesPounds: fmtPounds(
        plCur.staffCosts + plCur.depreciation + plCur.otherCharges,
      ),
      otherIncomePounds: fmtPounds(plCur.interestIncome),
      tangibleAssetsPounds: fmtPounds(bsCur.fixedAssets),
      cashAtBankPounds: fmtPounds(bsCur.totalCurrentAssets),
      debtorsPounds: "0.00",
      creditorsPounds: fmtPounds(bsCur.totalCreditorsWithin),
      calledUpShareCapitalPounds: fmtPounds(bsCur.shareCapital),
      profitAndLossAccountPounds: fmtPounds(bsCur.retainedEarnings),
      questionnaire: {
        period_dates: true,
        accounts_attached: true,
        computations_attached: true,
        declaration: true,
        repayments: false,
        estimated_figures: false,
        close_company_loans: false,
        group_relief: false,
        rd_claim: false,
        capital_allowances: num(capitalAllowances) > 0,
        associated_companies: 0,
      },
    });
    setDraftId(res.draft.id);
    setTaxable(res.draft.taxableProfitPence ?? null);
    setPreview(res.xmlPreview);
    saveProgress({ draftId: res.draft.id });
    return res.draft.id;
  }

  async function downloadDraft(kind: "ct600" | "accounts" | "computation") {
    if (!clientId) throw new Error("Client is required for downloads");
    const id = await ensureCtDraft();
    const pack = await downloadCt600Draft(id, clientId, kind, {
      declarantName: declarant,
      declarantStatus: positionStatus,
    });
    saveDownloadFiles(pack.files);
  }

  async function loadChAccountsPreview() {
    if (!needsAccounts || !company.companyNumber) {
      setChPreviewHtml(null);
      setChPreviewError(null);
      return;
    }
    setChPreviewLoading(true);
    setChPreviewError(null);
    try {
      const priorFromForm = yearHasAnyFigures(bsPrevious);
      const res = await previewChAccountsHtml({
        companyName: company.name,
        companyNumber: company.companyNumber,
        periodStart,
        periodEnd,
        dormant: isDormant,
        directorName,
        approvalDate,
        averageEmployees: Math.max(0, Math.round(Number(avgEmployees) || 0)),
        fixedAssetsPence: Math.round(bsCur.fixedAssets * 100),
        currentAssetsPence: Math.round(bsCur.totalCurrentAssets * 100),
        creditorsWithinPence: Math.round(bsCur.totalCreditorsWithin * 100),
        creditorsAfterPence: Math.round(bsCur.creditorsAfter * 100),
        shareCapitalPence: Math.round(bsCur.shareCapital * 100),
        retainedEarningsPence: Math.round(bsCur.retainedEarnings * 100),
        calledUpShareCapitalNotPaidPence: Math.round(bsCur.shareCapital * 100),
        priorFixedAssetsPence: priorFromForm
          ? Math.round(bsPrev.fixedAssets * 100)
          : priorYearComparatives?.fixedAssetsPence ?? null,
        priorCurrentAssetsPence: priorFromForm
          ? Math.round(bsPrev.totalCurrentAssets * 100)
          : priorYearComparatives
            ? (priorYearComparatives.cashAtBankPence ?? 0) +
              (priorYearComparatives.otherDebtorsPence ?? 0)
            : null,
        priorCreditorsWithinPence: priorFromForm
          ? Math.round(bsPrev.totalCreditorsWithin * 100)
          : priorYearComparatives?.creditorsWithinOneYearPence ?? null,
        priorCreditorsAfterPence: priorFromForm
          ? Math.round(bsPrev.creditorsAfter * 100)
          : priorYearComparatives?.creditorsAfterOneYearPence ?? null,
        priorShareCapitalPence: priorFromForm
          ? Math.round(bsPrev.shareCapital * 100)
          : priorYearComparatives?.shareCapitalPence ?? null,
        priorRetainedEarningsPence: priorFromForm
          ? Math.round(bsPrev.retainedEarnings * 100)
          : priorYearComparatives?.profitAndLossReservePence ?? null,
        priorCalledUpShareCapitalNotPaidPence: priorFromForm
          ? Math.round(bsPrev.shareCapital * 100)
          : priorYearComparatives?.shareCapitalPence ?? null,
        priorPeriodEnd: priorYearMadeUpTo || previousPeriodEnd,
        priorAverageEmployees: Math.max(
          0,
          Math.round(Number(avgEmployees) || 0),
        ),
        enforceDirectorMatch: true,
      });
      if (!res.ok) {
        setChPreviewHtml(null);
        setChPreviewError(res.error);
        return;
      }
      setChPreviewHtml(res.html);
      setDirectorName(res.directorName);
    } catch (err) {
      setChPreviewHtml(null);
      setChPreviewError(
        err instanceof Error ? err.message : "Could not build Companies House preview",
      );
    } finally {
      setChPreviewLoading(false);
    }
  }

  function viewDraft() {
    setError(null);
    setReviewedPack(false);
    if (!directorName.trim()) {
      setError("Select the director name for signing.");
      return;
    }
    if (needsCt && (!declarant.trim() || !positionStatus.trim())) {
      setError("Please complete the tax return declaration fields.");
      return;
    }
    if (!needsCt) {
      start(async () => {
        try {
          await loadChAccountsPreview();
          setPhase(1);
          saveProgress({ phase: 1 });
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Failed to build accounts preview",
          );
        }
      });
      return;
    }
    if (!clientId) {
      // Public CH flow — review figures first; CT600 submit needs a practice client
      start(async () => {
        try {
          await loadChAccountsPreview();
          setPhase(1);
          saveProgress({ phase: 1 });
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Failed to build accounts preview",
          );
        }
      });
      return;
    }
    start(async () => {
      try {
        const id = await ensureCtDraft();
        await loadChAccountsPreview();
        setPhase(1);
        saveProgress({ phase: 1, draftId: id });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to build draft");
      }
    });
  }

  const filingLabel =
    FILING_MODES.find((m) => m.id === filingMode)?.title ?? filingMode;
  const typeLabel =
    COMPANY_TYPES.find((t) => t.id === companyType)?.title ?? companyType;

  if (confirmation) {
    return (
      <div className="mx-auto max-w-4xl space-y-8 py-10 pb-16">
        <FilingConfirmation
          ok={confirmation.ok}
          kind={confirmation.kind}
          title={confirmation.title}
          subtitle={confirmation.subtitle}
          correlationId={confirmation.correlationId}
          details={confirmation.details}
          onDone={() => {
            setConfirmation(null);
            setGgPassword("");
            router.refresh();
          }}
          onRetry={() => {
            setConfirmation(null);
            setError(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16">
      <nav
        aria-label="Filing progress"
        className="flex flex-wrap items-center justify-center gap-3 border-b border-line pb-5"
      >
        {CT600_PHASES.map((p, i) => (
          <div key={p.id} className="flex items-center gap-3">
            <span
              className="filing-step"
              data-active={phase === i || undefined}
              data-done={phase > i || undefined}
            >
              <span>{i + 1}</span>
              {p.label}
            </span>
            {i < CT600_PHASES.length - 1 && (
              <span
                className={`hidden h-px w-8 sm:block ${
                  phase > i ? "bg-sea" : "bg-line"
                }`}
                aria-hidden
              />
            )}
          </div>
        ))}
      </nav>

      {phase === 0 && (
        <>
          <header className="text-center">
            <h1 className="display text-4xl text-ink sm:text-5xl">
              Enter Details
            </h1>
          </header>

          {/* Company summary */}
          <section className="rounded-2xl border border-sea/25 bg-sea/5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-ink">
                  {company.name}
                  {company.companyNumber ? (
                    <span className="ml-2 text-base font-normal text-ink-soft">
                      ({company.companyNumber})
                    </span>
                  ) : null}
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {company.registeredOffice ?? "Registered office not set"}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
                  isDormant
                    ? "bg-danger/10 text-danger"
                    : "bg-sky-100 text-sky-800"
                }`}
              >
                {typeLabel}
              </span>
            </div>
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-soft">Director</dt>
                <dd className="font-medium text-ink">{directorName || "—"}</dd>
              </div>
              <div>
                <dt className="text-ink-soft">Accounts &amp; tax period</dt>
                <dd className="font-medium text-ink">
                  Year to {formatPeriodLabel(periodEnd)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-soft">Filing</dt>
                <dd className="font-medium text-ink">{filingLabel}</dd>
              </div>
              {company.companyStatus && (
                <div>
                  <dt className="text-ink-soft">Status</dt>
                  <dd className="font-medium capitalize text-ink">
                    {company.companyStatus}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Company type */}
          <section>
            <h2 className="text-lg font-semibold text-ink">
              What type of company is this?
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {COMPANY_TYPES.map((t) => (
                <SelectCard
                  key={t.id}
                  selected={companyType === t.id}
                  title={t.title}
                  blurb={t.blurb}
                  onClick={() => applyCompanyType(t.id)}
                />
              ))}
            </div>
            {isDormant && (
              <InfoBanner>
                {needsAccounts
                  ? "Dormant filing focuses on the balance sheet. Profit & loss is hidden when there are no significant accounting transactions."
                  : needsCt
                    ? "Dormant CT600 — profit & loss and balance sheet are not required. Hydra attaches simplified dormant accounts to HMRC using share capital only."
                    : "Dormant company — no significant accounting transactions in the period."}
              </InfoBanner>
            )}
          </section>

          {/* Filing mode */}
          {!lockFilingMode && (
          <section>
            <h2 className="text-lg font-semibold text-ink">
              Select what you would like to file
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {FILING_MODES.map((m) => (
                <SelectCard
                  key={m.id}
                  selected={filingMode === m.id}
                  title={m.title}
                  blurb={m.blurb}
                  onClick={() => setFilingMode(m.id)}
                />
              ))}
            </div>
            {extendedPeriod && needsCt && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-ink">
                <p className="font-semibold">
                  Extended accounting period detected
                </p>
                <p className="mt-1 text-ink-soft">
                  This period is {periodDays} days. HMRC generally requires
                  separate CT600 returns when an accounting period exceeds 12
                  months.
                </p>
              </div>
            )}
          </section>
          )}
          {lockFilingMode && (
            <p className="rounded-xl border border-sea/20 bg-sea/5 px-4 py-3 text-sm text-ink">
              Filing: <span className="font-semibold">{filingLabel}</span>
            </p>
          )}
          {extendedPeriod && needsCt && lockFilingMode && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-ink">
              <p className="font-semibold">
                Extended accounting period detected
              </p>
              <p className="mt-1 text-ink-soft">
                This period is {periodDays} days. HMRC generally requires
                separate CT600 returns when an accounting period exceeds 12
                months.
              </p>
            </div>
          )}

          {/* Accounting period — CT600 locks dates chosen on the period picker */}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">Accounting period</h2>
            {lockFilingMode ? (
              <p className="text-sm text-ink">
                {formatPeriodLabel(periodStart)} – {formatPeriodLabel(periodEnd)}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      checked={!customPeriod}
                      onChange={() => setCustomPeriod(false)}
                    />
                    This year ({formatPeriodLabel(periodStart)} –{" "}
                    {formatPeriodLabel(periodEnd)})
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      checked={customPeriod}
                      onChange={() => setCustomPeriod(true)}
                    />
                    Custom dates
                  </label>
                </div>
                {customPeriod && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="ye-start">
                        Period start
                      </label>
                      <UkDateField
                        id="ye-start"
                        className="input"
                        value={periodStart}
                        onChange={(iso) => setPeriodStart(iso)}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="ye-end">
                        Period end
                      </label>
                      <UkDateField
                        id="ye-end"
                        className="input"
                        value={periodEnd}
                        onChange={(iso) => setPeriodEnd(iso)}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* P&L / BS / Tax stay collapsed until opened; only after a period is set above. */}
          {showPl && periodStart && periodEnd && (
            <Collapsible
              title="Profit & Loss"
              open={plOpen}
              onToggle={() => setPlOpen((v) => !v)}
            >
              <TwoYearTable
                currentLabel={yearToLabel(periodEnd)}
                previousLabel={yearToLabel(previousPeriodEnd)}
                showPrevious={false}
              >
                <InputRow
                  label="Turnover"
                  current={plCurrent.turnover}
                  previous={plPrevious.turnover}
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, turnover: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, turnover: v }))
                  }
                />
                <InputRow
                  label="Interest income"
                  current={plCurrent.interestIncome}
                  previous={plPrevious.interestIncome}
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, interestIncome: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, interestIncome: v }))
                  }
                />
                <ComputedRow
                  label="Total income"
                  current={fmtDisplay(plCur.totalIncome, false, blankTotals)}
                  previous={fmtDisplay(plPrev.totalIncome, false, blankTotals)}
                  emphasis
                />
                <InputRow
                  label="Cost of raw materials and consumables"
                  current={plCurrent.costOfMaterials}
                  previous={plPrevious.costOfMaterials}
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, costOfMaterials: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, costOfMaterials: v }))
                  }
                  brackets
                />
                <InputRow
                  label="Staff costs"
                  current={plCurrent.staffCosts}
                  previous={plPrevious.staffCosts}
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, staffCosts: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, staffCosts: v }))
                  }
                  brackets
                />
                <InputRow
                  label="Depreciation and other amounts written off assets"
                  current={plCurrent.depreciation}
                  previous={plPrevious.depreciation}
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, depreciation: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, depreciation: v }))
                  }
                  brackets
                />
                <InputRow
                  label="Other charges"
                  current={plCurrent.otherCharges}
                  previous={plPrevious.otherCharges}
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, otherCharges: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, otherCharges: v }))
                  }
                  brackets
                />
                <ComputedRow
                  label="Total expenses"
                  current={fmtDisplay(plCur.totalExpenses, true, blankTotals)}
                  previous={fmtDisplay(plPrev.totalExpenses, true, blankTotals)}
                  emphasis
                />
                <ComputedRow
                  label="Profit before tax"
                  current={fmtDisplay(plCur.profitBeforeTax, false, blankTotals)}
                  previous={fmtDisplay(
                    plPrev.profitBeforeTax,
                    false,
                    blankTotals,
                  )}
                  emphasis
                />
                <InputRow
                  label="Corporation tax"
                  current={
                    plCurrent.corporationTax ||
                    (plCur.corporationTaxIsAuto
                      ? fmtPounds(plCur.corporationTax)
                      : "")
                  }
                  previous={
                    plPrevious.corporationTax ||
                    (plPrev.corporationTaxIsAuto
                      ? fmtPounds(plPrev.corporationTax)
                      : "")
                  }
                  onCurrent={(v) =>
                    setPlCurrent((p) => ({ ...p, corporationTax: v }))
                  }
                  onPrevious={(v) =>
                    setPlPrevious((p) => ({ ...p, corporationTax: v }))
                  }
                  brackets
                />
                <ComputedRow
                  label="Profit for the year"
                  current={fmtDisplay(plCur.profitForYear, false, blankTotals)}
                  previous={fmtDisplay(plPrev.profitForYear, false, blankTotals)}
                  emphasis
                />
              </TwoYearTable>
            </Collapsible>
          )}

          {/* CT600-only: minimal share capital for HMRC iXBRL (no full balance sheet) */}
          {needsCt && !needsAccounts && (
            <section className="space-y-3 rounded-2xl border border-line p-5">
              <h2 className="text-lg font-semibold text-ink">
                Share capital for HMRC attachment
              </h2>
              <p className="text-sm text-ink-soft">
                CT600 requires simplified iXBRL accounts. Enter called-up share
                capital — other balance sheet lines are not needed for this
                filing mode.
              </p>
              <div className="max-w-xs">
                <label className="label" htmlFor="ye-ct-share-capital">
                  Share capital (£)
                </label>
                <input
                  id="ye-ct-share-capital"
                  className="input mono"
                  inputMode="decimal"
                  value={bsCurrent.shareCapital}
                  onChange={(e) =>
                    setBsCurrent((p) => ({ ...p, shareCapital: e.target.value }))
                  }
                />
              </div>
            </section>
          )}

          {/* Balance Sheet — Companies House accounts / both */}
          {showBalanceSheet && periodStart && periodEnd && (
          <Collapsible
            title="Balance Sheet"
            open={bsOpen}
            onToggle={() => setBsOpen((v) => !v)}
            action={
              <div className="flex flex-wrap items-center gap-2">
                {(priorHasFigures || canFetchPriorYear) && (
                  <button
                    type="button"
                    className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-sand"
                    disabled={pending}
                    onClick={(e) => {
                      e.stopPropagation();
                      start(async () => {
                        await loadAndApplyPriorYearFigures();
                      });
                    }}
                  >
                    {pending ? "Loading…" : "Bring forward last year"}
                  </button>
                )}
                <button
                  type="button"
                  className="rounded-lg border border-sea px-3 py-1.5 text-sm font-semibold text-sea hover:bg-sea/5"
                  onClick={(e) => {
                    e.stopPropagation();
                    setError(null);
                    setImportOpen(true);
                  }}
                >
                  Import
                </button>
              </div>
            }
          >
            <LastFiledAccountsCard filing={lastFiledAccounts} />
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink-soft">
                Category
              </span>
              <span className="rounded-md border border-sea px-2 py-0.5 text-xs font-semibold text-sea">
                Show all
              </span>
            </div>
            <TwoYearTable
              currentLabel={yearToLabel(periodEnd)}
              previousLabel={yearToLabel(previousPeriodEnd)}
              showPrevious={showPriorYear}
            >
              <InputRow
                label="Fixed Assets"
                current={bsCurrent.fixedAssets}
                previous={bsPrevious.fixedAssets}
                onCurrent={(v) =>
                  setBsCurrent((p) => ({ ...p, fixedAssets: v }))
                }
                onPrevious={(v) =>
                  setBsPrevious((p) => ({ ...p, fixedAssets: v }))
                }
              />
              <InputRow
                label="Total Current Assets"
                current={bsCurrent.totalCurrentAssets}
                previous={bsPrevious.totalCurrentAssets}
                onCurrent={(v) =>
                  setBsCurrent((p) => ({ ...p, totalCurrentAssets: v }))
                }
                onPrevious={(v) =>
                  setBsPrevious((p) => ({ ...p, totalCurrentAssets: v }))
                }
              />
              <InputRow
                label="Creditors: amounts falling due within one year"
                current={bsCurrent.creditorsWithinOneYear}
                previous={bsPrevious.creditorsWithinOneYear}
                onCurrent={(v) =>
                  setBsCurrent((p) => ({
                    ...p,
                    creditorsWithinOneYear: v,
                    corporationTaxPayable: "",
                  }))
                }
                onPrevious={(v) =>
                  setBsPrevious((p) => ({
                    ...p,
                    creditorsWithinOneYear: v,
                    corporationTaxPayable: "",
                  }))
                }
                brackets
              />
              <ComputedRow
                label="Net Current Assets"
                current={fmtDisplay(bsCur.netCurrentAssets, false, blankTotals)}
                previous={fmtDisplay(
                  bsPrev.netCurrentAssets,
                  false,
                  blankTotals,
                )}
                emphasis
              />
              <ComputedRow
                label="Total Assets Less Current Liabilities"
                current={fmtDisplay(
                  bsCur.totalAssetsLessCurrent,
                  false,
                  blankTotals,
                )}
                previous={fmtDisplay(
                  bsPrev.totalAssetsLessCurrent,
                  false,
                  blankTotals,
                )}
                emphasis
              />
              <InputRow
                label="Creditors: amounts falling due after more than one year"
                current={bsCurrent.creditorsAfterOneYear}
                previous={bsPrevious.creditorsAfterOneYear}
                onCurrent={(v) =>
                  setBsCurrent((p) => ({ ...p, creditorsAfterOneYear: v }))
                }
                onPrevious={(v) =>
                  setBsPrevious((p) => ({ ...p, creditorsAfterOneYear: v }))
                }
                brackets
              />
              <ComputedRow
                label="Net Assets"
                current={fmtDisplay(bsCur.netAssets, false, blankTotals)}
                previous={fmtDisplay(bsPrev.netAssets, false, blankTotals)}
                emphasis
              />
              <InputRow
                label="Share Capital"
                current={bsCurrent.shareCapital}
                previous={bsPrevious.shareCapital}
                onCurrent={(v) =>
                  setBsCurrent((p) => ({ ...p, shareCapital: v }))
                }
                onPrevious={(v) =>
                  setBsPrevious((p) => ({ ...p, shareCapital: v }))
                }
              />
              <InputRow
                label="Retained Earnings"
                current={bsCurrent.retainedEarnings}
                previous={bsPrevious.retainedEarnings}
                onCurrent={(v) =>
                  setBsCurrent((p) => ({ ...p, retainedEarnings: v }))
                }
                onPrevious={(v) =>
                  setBsPrevious((p) => ({ ...p, retainedEarnings: v }))
                }
              />
              <ComputedRow
                label="Shareholders' Funds"
                current={fmtDisplay(bsCur.shareholdersFunds, false, blankTotals)}
                previous={fmtDisplay(
                  bsPrev.shareholdersFunds,
                  false,
                  blankTotals,
                )}
                emphasis
              />
            </TwoYearTable>
          </Collapsible>
          )}

          {/* Tax Computation — CT600 only & both */}
          {needsCt && periodStart && periodEnd && (
            <Collapsible
              title="Tax Computation — Current Year"
              open={taxOpen}
              onToggle={() => setTaxOpen((v) => !v)}
              tint
            >
              <div className="space-y-5">
                <div>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-sea">
                    Trading profits
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ReadField
                      label="Trading profit / (loss) per accounts"
                      value={fmtDisplay(tradingProfitAccounts)}
                    />
                    <div>
                      <label className="label">
                        Additions (e.g. depreciation not deductible)
                      </label>
                      <input
                        className="input mono"
                        value={additions}
                        onChange={(e) => setAdditions(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="label">Deductions</label>
                      <input
                        className="input mono"
                        value={deductions}
                        onChange={(e) => setDeductions(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="label">Capital allowances</label>
                      <input
                        className="input mono"
                        value={capitalAllowances}
                        onChange={(e) => setCapitalAllowances(e.target.value)}
                      />
                    </div>
                    <ReadField
                      label="Adjusted trading profit / (loss)"
                      value={fmtDisplay(adjustedTrading)}
                    />
                  </div>
                </div>
                <div>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-sea">
                    Availability of losses
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label">Losses brought forward</label>
                      <input
                        className="input mono"
                        value={lossesBroughtForward}
                        onChange={(e) => setLossesBroughtForward(e.target.value)}
                      />
                    </div>
                    <ReadField
                      label="Profits after losses brought forward"
                      value={fmtDisplay(afterLosses)}
                    />
                  </div>
                </div>
                <div>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-sea">
                    Corporation tax — net taxable
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label">Qualifying donations</label>
                      <input
                        className="input mono"
                        value={qualifyingDonations}
                        onChange={(e) =>
                          setQualifyingDonations(e.target.value)
                        }
                      />
                    </div>
                    <ReadField
                      label="Net taxable profit / (loss)"
                      value={fmtDisplay(afterDonations)}
                    />
                  </div>
                </div>
              </div>
            </Collapsible>
          )}

          {/* Accounts Information — all three filing modes */}
          <section className="space-y-3 rounded-2xl border border-line p-5">
            <h2 className="text-lg font-semibold text-ink">
              Accounts Information
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="ye-director">
                  Director Name (for signing)
                </label>
                <select
                  id="ye-director"
                  className="input"
                  value={directorName}
                  onChange={(e) => {
                    setDirectorName(e.target.value);
                    if (!declarant || directorOptions.includes(declarant)) {
                      setDeclarant(e.target.value);
                    }
                  }}
                >
                  {directorOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="ye-approval">
                  Accounts Approval Date
                </label>
                <UkDateField id="ye-approval" className="input" value={approvalDate} onChange={(iso) => setApprovalDate(iso)}
                />
              </div>
              <div>
                <label className="label" htmlFor="ye-employees">
                  Average # of Employees
                </label>
                <input
                  id="ye-employees"
                  className="input mono"
                  inputMode="numeric"
                  value={avgEmployees}
                  onChange={(e) =>
                    setAvgEmployees(e.target.value.replace(/[^\d]/g, ""))
                  }
                />
              </div>
            </div>
          </section>

          {/* Tax Return Declaration — CT600 only & both */}
          {needsCt && (
            <section className="space-y-3 rounded-2xl border border-line p-5">
              <h2 className="text-lg font-semibold text-ink">
                Tax Return Declaration
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="ye-declarant">
                    Person Making Declaration
                  </label>
                  <select
                    id="ye-declarant"
                    className="input"
                    value={declarant}
                    onChange={(e) => setDeclarant(e.target.value)}
                  >
                    {directorOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="ye-position">
                    Position / Status
                  </label>
                  <input
                    id="ye-position"
                    className="input"
                    value={positionStatus}
                    onChange={(e) => setPositionStatus(e.target.value)}
                  />
                </div>
              </div>
            </section>
          )}

          <FormErrorBanner error={error} />

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              className="btn btn-secondary flex-1"
              onClick={() => saveProgress()}
            >
              Save Progress
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={pending}
              onClick={viewDraft}
            >
              {pending ? "Building draft…" : "View Draft Submission"}
            </button>
          </div>
          {lastSaved && (
            <p className="text-center text-xs text-ink-soft">
              Saved at {lastSaved}.
            </p>
          )}
        </>
      )}

      {phase === 1 && (
        <ReviewPhase
          companyName={company.name}
          periodStart={periodStart}
          periodEnd={periodEnd}
          previousPeriodEnd={previousPeriodEnd}
          filingLabel={filingLabel}
          plCur={plCur}
          plPrev={plPrev}
          bsCur={bsCur}
          bsPrev={bsPrev}
          showPl={showPl}
          showBalanceSheet={showBalanceSheet}
          showBsPriorYear={showPriorYear}
          needsCt={needsCt}
          needsAccounts={needsAccounts}
          directorName={directorName}
          approvalDate={approvalDate}
          avgEmployees={avgEmployees}
          error={error}
          downloadPending={pending}
          chPreviewHtml={chPreviewHtml}
          chPreviewError={chPreviewError}
          chPreviewLoading={chPreviewLoading}
          reviewedPack={reviewedPack}
          onReviewedPackChange={setReviewedPack}
          onReloadChPreview={() =>
            start(async () => {
              await loadChAccountsPreview();
            })
          }
          onDownloadChHtml={
            needsAccounts && chPreviewHtml
              ? () => {
                  const blob = new Blob([chPreviewHtml], {
                    type: "application/xhtml+xml",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${(company.companyNumber || "accounts").replace(/[^A-Z0-9]/gi, "")}_CH_preview_${periodEnd}.xhtml`;
                  a.click();
                  URL.revokeObjectURL(url);
                }
              : undefined
          }
          onDownloadCt600={
            needsCt && clientId
              ? () =>
                  start(async () => {
                    setError(null);
                    try {
                      await downloadDraft("ct600");
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : "Download failed",
                      );
                    }
                  })
              : undefined
          }
          onDownloadComputation={
            needsCt && clientId
              ? () =>
                  start(async () => {
                    setError(null);
                    try {
                      await downloadDraft("computation");
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : "Download failed",
                      );
                    }
                  })
              : undefined
          }
          onDownloadAccounts={
            needsAccounts && clientId
              ? () =>
                  start(async () => {
                    setError(null);
                    try {
                      await downloadDraft("accounts");
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : "Download failed",
                      );
                    }
                  })
              : undefined
          }
          emailCt600={
            clientId ? (
              <EmailToClientButton
                clientId={clientId}
                defaultEmail={contactEmail}
                compact
                label="Email to client"
                subject={`CT600 — ${company.name}`}
                message={`Please find attached the CT600 for ${company.name}.\n\nKind regards`}
                prepareArtifact={async () => {
                  const id = await ensureCtDraft();
                  return {
                    type: "ct_pack" as const,
                    returnId: id,
                    kind: "ct600" as const,
                  };
                }}
              />
            ) : null
          }
          emailComputation={
            clientId ? (
              <EmailToClientButton
                clientId={clientId}
                defaultEmail={contactEmail}
                compact
                label="Email to client"
                subject={`CT computation — ${company.name}`}
                message={`Please find attached the corporation tax computation for ${company.name}.\n\nKind regards`}
                prepareArtifact={async () => {
                  const id = await ensureCtDraft();
                  return {
                    type: "ct_pack" as const,
                    returnId: id,
                    kind: "computation" as const,
                  };
                }}
              />
            ) : null
          }
          emailAccounts={
            clientId ? (
              <EmailToClientButton
                clientId={clientId}
                defaultEmail={contactEmail}
                compact
                className="btn btn-primary text-xs"
                label="Email accounts"
                subject={`Year end accounts — ${company.name}`}
                message={`Please find attached the year end accounts for ${company.name}.\n\nKind regards`}
                prepareArtifact={async () => {
                  const id = await ensureCtDraft();
                  return {
                    type: "ct_pack" as const,
                    returnId: id,
                    kind: "accounts" as const,
                  };
                }}
              />
            ) : null
          }
          onBack={() => setPhase(0)}
          onNext={() => {
            saveProgress({ phase: 2 });
            setPhase(2);
          }}
        />
      )}

      {phase === 2 && (
        <div className="space-y-5">
          <header className="text-center">
            <h1 className="display text-4xl text-ink">Submit Returns</h1>
            <p className="mt-2 text-sm text-ink-soft">
              Complete the selected filings for {company.name}.
            </p>
          </header>

          {needsCt && (
            <div className="rounded-2xl border border-line p-5">
              <h2 className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                Corporation Tax (
                <span className="inline-flex items-center gap-0.5">
                  CT600
                  <AbbrInfo code="CT600" />
                </span>
                )
              </h2>
              {clientId ? (
                <>
                  <p className="mt-1 text-sm text-ink-soft">
                    Enter the client&apos;s Government Gateway User ID and
                    password to submit. You can download the filled CT600 PDF
                    again from the cards below.
                  </p>
                  <div
                    className={`mt-4 grid gap-3 ${needsAccounts ? "sm:grid-cols-2" : "max-w-md"}`}
                  >
                    {needsAccounts && (
                    <button
                      type="button"
                      disabled={!clientId || pending}
                      onClick={() =>
                        start(async () => {
                          if (!clientId) return;
                          setError(null);
                          setMessage(null);
                          try {
                            await downloadDraft("accounts");
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Download failed",
                            );
                          }
                        })
                      }
                      className="group flex items-start gap-3 rounded-2xl border border-line bg-white p-4 text-left transition hover:border-sea/40 hover:bg-sea/[0.03] disabled:opacity-50"
                    >
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sea/10 text-sea"
                        aria-hidden
                      >
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        >
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <path d="M14 2v6h6" />
                          <path d="M8 13h8M8 17h5" />
                        </svg>
                      </span>
                      <span>
                        <span className="block font-semibold text-ink">
                          Year end accounts
                        </span>
                        <span className="mt-0.5 block text-sm text-ink-soft">
                          Download accounts PDF for review
                        </span>
                      </span>
                    </button>
                    )}
                    <button
                      type="button"
                      disabled={!clientId || pending}
                      onClick={() =>
                        start(async () => {
                          if (!clientId) return;
                          setError(null);
                          setMessage(null);
                          try {
                            await downloadDraft("ct600");
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Download failed",
                            );
                          }
                        })
                      }
                      className="group flex items-start gap-3 rounded-2xl border border-line bg-white p-4 text-left transition hover:border-sea/40 hover:bg-sea/[0.03] disabled:opacity-50"
                    >
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sea/10 text-sea"
                        aria-hidden
                      >
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        >
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <path d="M14 2v6h6" />
                          <path d="M9 15h6" />
                        </svg>
                      </span>
                      <span>
                        <span className="inline-flex items-center gap-1 font-semibold text-ink">
                          CT600 download
                          <AbbrInfo code="CT600" />
                        </span>
                        <span className="mt-0.5 block text-sm text-ink-soft">
                          Filled CT600 form with your return figures
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!clientId || pending}
                      onClick={() =>
                        start(async () => {
                          if (!clientId) return;
                          setError(null);
                          setMessage(null);
                          try {
                            await downloadDraft("computation");
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Download failed",
                            );
                          }
                        })
                      }
                      className="group flex items-start gap-3 rounded-2xl border border-line bg-white p-4 text-left transition hover:border-sea/40 hover:bg-sea/[0.03] disabled:opacity-50"
                    >
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sea/10 text-sea"
                        aria-hidden
                      >
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        >
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <path d="M14 2v6h6" />
                          <path d="M8 13h8M8 17h8" />
                        </svg>
                      </span>
                      <span>
                        <span className="inline-flex items-center gap-1 font-semibold text-ink">
                          CT computation
                          <AbbrInfo code="CT" />
                        </span>
                        <span className="mt-0.5 block text-sm text-ink-soft">
                          Taxable profits and corporation tax charge
                        </span>
                      </span>
                    </button>
                  </div>
                  {clientId ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {needsAccounts ? (
                        <EmailToClientButton
                          clientId={clientId}
                          defaultEmail={contactEmail}
                          compact
                          label="Email accounts"
                          subject={`Year end accounts — ${company.name}`}
                          message={`Please find attached the year end accounts for ${company.name}.\n\nKind regards`}
                          prepareArtifact={async () => ({
                            type: "ct_pack" as const,
                            returnId: await ensureCtDraft(),
                            kind: "accounts" as const,
                          })}
                        />
                      ) : null}
                      <EmailToClientButton
                        clientId={clientId}
                        defaultEmail={contactEmail}
                        compact
                        label="Email CT600"
                        subject={`CT600 — ${company.name}`}
                        message={`Please find attached the CT600 for ${company.name}.\n\nKind regards`}
                        prepareArtifact={async () => ({
                          type: "ct_pack" as const,
                          returnId: await ensureCtDraft(),
                          kind: "ct600" as const,
                        })}
                      />
                      <EmailToClientButton
                        clientId={clientId}
                        defaultEmail={contactEmail}
                        compact
                        label="Email computation"
                        subject={`CT computation — ${company.name}`}
                        message={`Please find attached the corporation tax computation for ${company.name}.\n\nKind regards`}
                        prepareArtifact={async () => ({
                          type: "ct_pack" as const,
                          returnId: await ensureCtDraft(),
                          kind: "computation" as const,
                        })}
                      />
                    </div>
                  ) : null}
                  {clientId ? (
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
                      live={ctSubmitInfo?.live === true}
                    />
                  ) : null}
                  <FormErrorBanner error={error} />
                  {message && (
                    <p className="mt-2 text-sm font-semibold text-ok">{message}</p>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary mt-4"
                    disabled={
                      !clientId ||
                      pending ||
                      (ctSubmitInfo?.live === true &&
                        !gatewayCredentialsReady(
                          ggUserId,
                          ggPassword,
                          hasSavedPassword,
                        )) ||
                      ctSubmitInfo?.vendorIdConfigured === false
                    }
                    onClick={() =>
                      start(async () => {
                        if (!clientId) return;
                        setError(null);
                        setMessage(null);
                        try {
                          const id = await ensureCtDraft();
                          const res = await submitCt600(id, clientId, {
                            senderId: ggUserId.trim() || undefined,
                            senderPassword: ggPassword.trim() || undefined,
                            useSavedPassword:
                              hasSavedPassword && !ggPassword.trim(),
                            rememberPassword,
                            declarantName: declarant,
                            declarantStatus: positionStatus,
                          });
                          if (rememberPassword && ggPassword.trim()) {
                            setHasSavedPassword(true);
                            setRememberPassword(false);
                          }
                          setConfirmation({
                            ok: Boolean(res.res.ok),
                            kind: "Corporation Tax · CT600",
                            title: res.res.ok
                              ? "CT600 accepted"
                              : "CT600 rejected",
                            subtitle: res.res.ok
                              ? "Return lodged with HMRC Transaction Engine."
                              : res.res.errorMessage ??
                                "HMRC did not accept this return. Check the error below and try again.",
                            correlationId: res.res.correlationId,
                            details: [
                              {
                                label: "Period",
                                value: `${periodStart} → ${periodEnd}`,
                              },
                              {
                                label: "Environment",
                                value:
                                  ctSubmitInfo?.env === "production"
                                    ? "Live"
                                    : "Test",
                              },
                            ],
                          });
                          setGgPassword("");
                          router.refresh();
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : "Submit failed",
                          );
                        }
                      })
                    }
                  >
                    {pending
                      ? "Submitting…"
                      : "Submit CT600 to HMRC"}
                  </button>
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm text-ink-soft">
                    CT600 submission needs a practice client with UTR and HMRC
                    connection. Sign in to continue from your desk, or file
                    accounts only below.
                  </p>
                  <Link
                    href={submitSignInHref}
                    className="btn btn-primary mt-4 inline-flex"
                    onClick={() => saveProgress()}
                  >
                    Sign in to submit CT600
                  </Link>
                </>
              )}
            </div>
          )}

          {needsAccounts && (
            <div className="rounded-2xl border border-line p-5">
              <h2 className="font-semibold text-ink">
                Companies House accounts
              </h2>
              {authFromClient && companyAuthCode.trim() ? (
                <p className="mt-1 text-sm text-ink-soft">
                  Ready to continue — company authentication code is on file.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-ink-soft">
                    Enter the company authentication code to continue.
                  </p>
                  <label className="label mt-4">
                    Company authentication code
                    <span className="font-normal text-danger"> *</span>
                    <input
                      className={`input mt-1.5 mono ${
                        authAttempted && !companyAuthCode.trim()
                          ? "border-danger"
                          : ""
                      }`}
                      value={companyAuthCode}
                      onChange={(e) => {
                        setAuthFromClient(false);
                        setCompanyAuthCode(e.target.value);
                      }}
                      placeholder="Authentication code"
                      autoComplete="off"
                      required
                    />
                  </label>
                  {authAttempted && !companyAuthCode.trim() && (
                    <p className="mt-2 text-sm text-danger" role="alert">
                      Enter the company authentication code to continue.
                    </p>
                  )}
                </>
              )}
              {onContinueToPayment ? (
                <button
                  type="button"
                  className="btn btn-primary mt-4"
                  onClick={() => {
                    setAuthAttempted(true);
                    if (!companyAuthCode.trim()) return;
                    // Persist figures for the CH accounts XML builder after payment.
                    try {
                      sessionStorage.setItem(
                        `hydratax_year_end_figures_${company.companyNumber}`,
                        JSON.stringify({
                          companyNumber: company.companyNumber,
                          periodStart,
                          periodEnd,
                          previousPeriodEnd,
                          companyType,
                          pl: plCurrent,
                          plPrevious,
                          bs: mergeLegacyCorporationTaxIntoCreditors(bsCurrent),
                          bsPrevious:
                            mergeLegacyCorporationTaxIntoCreditors(bsPrevious),
                          directorName,
                        }),
                      );
                      sessionStorage.setItem(
                        `hydratax_ch_auth_${company.companyNumber}`,
                        companyAuthCode.trim(),
                      );
                    } catch {
                      /* ignore */
                    }
                    saveProgress();
                    onContinueToPayment({
                      periodStart,
                      periodEnd,
                      companyType,
                    });
                  }}
                >
                  Continue to payment
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary mt-4"
                  onClick={() => {
                    setAuthAttempted(true);
                    if (!companyAuthCode.trim()) return;
                    try {
                      sessionStorage.setItem(
                        `hydratax_year_end_figures_${company.companyNumber}`,
                        JSON.stringify({
                          companyNumber: company.companyNumber,
                          periodStart,
                          periodEnd,
                          previousPeriodEnd,
                          companyType,
                          pl: plCurrent,
                          plPrevious,
                          bs: mergeLegacyCorporationTaxIntoCreditors(bsCurrent),
                          bsPrevious:
                            mergeLegacyCorporationTaxIntoCreditors(bsPrevious),
                          directorName,
                        }),
                      );
                      sessionStorage.setItem(
                        `hydratax_ch_auth_${company.companyNumber}`,
                        companyAuthCode.trim(),
                      );
                    } catch {
                      /* ignore */
                    }
                    saveProgress();
                    window.location.href = accountsCheckoutHref;
                  }}
                >
                  Continue to accounts filing
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPhase(1)}
          >
            Back to review
          </button>
        </div>
      )}

      {message && <p className="text-sm font-semibold text-ok">{message}</p>}

      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
          role="presentation"
          onClick={() => setImportOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Import trial balance"
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-sea">
                  Trial balance
                </p>
                <h3 className="mt-1 text-xl font-semibold text-ink">
                  Import into P&amp;L and Balance Sheet
                </h3>
                <p className="mt-1 text-sm text-ink-soft">
                  Upload Excel or CSV for {formatPeriodLabel(periodStart)} –{" "}
                  {formatPeriodLabel(periodEnd)}. Adjust account mappings, then
                  apply.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary shrink-0 px-3 text-sm"
                onClick={() => setImportOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="mt-5 min-h-0 flex-1 overflow-y-auto">
              <TrialBalanceUpload
                clientId={clientId}
                purpose="ct600"
                periodStart={periodStart}
                periodEnd={periodEnd}
                applyLabel="Apply to form"
                onApplyFigures={({ figures }) => {
                  const mapped = figuresToPlBs(figures);
                  setPlCurrent(mapped.pl);
                  setBsCurrent(mapped.bs);
                  setPlOpen(true);
                  setBsOpen(true);
                  setImportOpen(false);
                  setError(null);
                  setMessage(
                    "Trial balance figures applied to the current year P&L and Balance Sheet.",
                  );
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PdfDownloadCard({
  title,
  description,
  actionLabel,
  pending,
  onClick,
  variant = "document",
  emailSlot,
}: {
  title: string;
  description: string;
  actionLabel: string;
  pending: boolean;
  onClick: () => void;
  variant?: "document" | "form";
  emailSlot?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
      <button
        type="button"
        disabled={pending}
        onClick={onClick}
        className="group flex w-full items-start gap-3 text-left transition hover:opacity-90 disabled:opacity-50"
      >
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sea/10 text-sea"
          aria-hidden
        >
          {variant === "form" ? (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6" />
              <path d="M9 15h6" />
            </svg>
          ) : (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6" />
              <path d="M8 13h8M8 17h5" />
            </svg>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">{title}</span>
          <span className="mt-0.5 block text-sm text-ink-soft">
            {pending ? "Preparing your PDF…" : description}
          </span>
          {!pending && (
            <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-sea group-hover:underline">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              {actionLabel}
            </span>
          )}
        </span>
      </button>
      {emailSlot ? <div className="pl-14">{emailSlot}</div> : null}
    </div>
  );
}

function ReviewPhase({
  companyName,
  periodStart,
  periodEnd,
  previousPeriodEnd,
  filingLabel,
  plCur,
  plPrev,
  bsCur,
  bsPrev,
  showPl,
  showBalanceSheet,
  showBsPriorYear = false,
  needsCt,
  needsAccounts,
  directorName,
  approvalDate,
  avgEmployees,
  error,
  downloadPending,
  chPreviewHtml,
  chPreviewError,
  chPreviewLoading,
  reviewedPack,
  onReviewedPackChange,
  onReloadChPreview,
  onDownloadChHtml,
  onDownloadCt600,
  onDownloadComputation,
  onDownloadAccounts,
  emailCt600,
  emailComputation,
  emailAccounts,
  onBack,
  onNext,
}: {
  companyName: string;
  periodStart: string;
  periodEnd: string;
  previousPeriodEnd: string;
  filingLabel: string;
  plCur: ReturnType<typeof derivePl>;
  plPrev: ReturnType<typeof derivePl>;
  bsCur: ReturnType<typeof deriveBs>;
  bsPrev: ReturnType<typeof deriveBs>;
  showPl: boolean;
  showBalanceSheet: boolean;
  showBsPriorYear?: boolean;
  needsCt: boolean;
  needsAccounts: boolean;
  directorName: string;
  approvalDate: string;
  avgEmployees: string;
  error: string | null;
  downloadPending: boolean;
  chPreviewHtml: string | null;
  chPreviewError: string | null;
  chPreviewLoading: boolean;
  reviewedPack: boolean;
  onReviewedPackChange: (value: boolean) => void;
  onReloadChPreview: () => void;
  onDownloadChHtml?: () => void;
  onDownloadCt600?: () => void;
  onDownloadComputation?: () => void;
  onDownloadAccounts?: () => void;
  emailCt600?: ReactNode;
  emailComputation?: ReactNode;
  emailAccounts?: ReactNode;
  onBack: () => void;
  onNext: () => void;
}) {
  const canProceed =
    reviewedPack &&
    (!needsAccounts || Boolean(chPreviewHtml)) &&
    !chPreviewLoading &&
    !chPreviewError;

  return (
    <div className="space-y-5">
      <header className="text-center">
        <h1 className="display text-4xl text-ink">Review Documents</h1>
        <p className="mt-2 text-sm text-ink-soft">
          {companyName} · {formatPeriodLabel(periodStart)} →{" "}
          {formatPeriodLabel(periodEnd)} · {filingLabel}
        </p>
        <p className="mt-2 text-sm text-ink-soft">
          Check the Companies House preview and download the CT600 / computation
          before you submit.
        </p>
      </header>

      {showPl && (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <p className="border-b border-line bg-sand/40 px-4 py-2 text-sm font-semibold text-ink">
            Profit &amp; Loss
          </p>
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="px-4 py-2 text-left font-semibold">Category</th>
                <th className="w-36 px-4 py-2 text-right font-semibold">
                  {yearToLabel(periodEnd)}
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Turnover", plCur.turnover, false],
                  ["Total income", plCur.totalIncome, false],
                  ["Total expenses", plCur.totalExpenses, true],
                  ["Profit before tax", plCur.profitBeforeTax, false],
                  ["Profit for the year", plCur.profitForYear, false],
                ] as const
              ).map(([label, c, brackets]) => (
                <tr key={label} className="border-b border-line/70">
                  <td className="px-4 py-2 font-medium text-ink">{label}</td>
                  <td className="mono px-4 py-2 text-right">
                    {fmtDisplay(c, brackets)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showBalanceSheet ? (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <p className="border-b border-line bg-sand/40 px-4 py-2 text-sm font-semibold text-ink">
            Balance Sheet
          </p>
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="px-4 py-2 text-left font-semibold">Category</th>
                <th className="w-36 px-3 py-2 text-right font-semibold">
                  {yearToLabel(periodEnd)}
                </th>
                {showBsPriorYear ? (
                  <th className="w-36 px-4 py-2 text-right font-semibold">
                    {yearToLabel(previousPeriodEnd)}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Fixed Assets", bsCur.fixedAssets, bsPrev.fixedAssets, false],
                  [
                    "Net Current Assets",
                    bsCur.netCurrentAssets,
                    bsPrev.netCurrentAssets,
                    false,
                  ],
                  ["Net Assets", bsCur.netAssets, bsPrev.netAssets, false],
                  [
                    "Shareholders' Funds",
                    bsCur.shareholdersFunds,
                    bsPrev.shareholdersFunds,
                    false,
                  ],
                ] as const
              ).map(([label, c, p, brackets]) => (
                <tr key={label} className="border-b border-line/70">
                  <td className="px-4 py-2 font-medium text-ink">{label}</td>
                  <td className="mono px-3 py-2 text-right">
                    {fmtDisplay(c, brackets)}
                  </td>
                  {showBsPriorYear ? (
                    <td className="mono px-4 py-2 text-right">
                      {fmtDisplay(p, brackets)}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : needsCt ? (
        <p className="rounded-xl border border-line bg-sand/30 px-4 py-3 text-sm text-ink-soft">
          Balance sheet omitted — CT600-only filing uses simplified HMRC
          accounts (share capital: {fmtDisplay(bsCur.shareCapital)}).
        </p>
      ) : null}

      {needsAccounts && (
        <section className="space-y-3 rounded-2xl border border-sea/30 bg-sea/[0.03] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-ink">
                Companies House accounts preview
              </h3>
              <p className="mt-1 text-sm text-ink-soft">
                Exact iXBRL document that will be filed — signed by{" "}
                {directorName || "—"} · approved{" "}
                {formatPeriodLabel(approvalDate)} · avg employees {avgEmployees}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-secondary text-sm"
                disabled={chPreviewLoading}
                onClick={onReloadChPreview}
              >
                {chPreviewLoading ? "Building…" : "Refresh preview"}
              </button>
              {onDownloadChHtml && (
                <button
                  type="button"
                  className="btn btn-secondary text-sm"
                  onClick={onDownloadChHtml}
                >
                  Download CH HTML
                </button>
              )}
            </div>
          </div>
          {chPreviewError && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-ink">
              {chPreviewError}
            </p>
          )}
          {chPreviewLoading && !chPreviewHtml && (
            <p className="py-10 text-center text-sm text-ink-soft">
              Building Companies House preview…
            </p>
          )}
          {chPreviewHtml && (
            <iframe
              title="Companies House accounts preview"
              className="h-[32rem] w-full rounded-xl border border-line bg-white"
              sandbox=""
              srcDoc={chPreviewHtml}
            />
          )}
        </section>
      )}

      {(onDownloadCt600 ||
        onDownloadComputation ||
        onDownloadAccounts ||
        onDownloadChHtml) && (
        <div className="space-y-3">
          <div>
            <h3 className="font-semibold text-ink">Download before you submit</h3>
            <p className="mt-1 text-sm text-ink-soft">
              Download and check every figure before Companies House or HMRC
              submission.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {onDownloadCt600 && (
              <PdfDownloadCard
                title="CT600 form"
                description="Filled CT600 with your company details and return figures."
                actionLabel="Download CT600 PDF"
                pending={downloadPending}
                onClick={onDownloadCt600}
                variant="form"
                emailSlot={emailCt600}
              />
            )}
            {onDownloadComputation && (
              <PdfDownloadCard
                title="CT computation"
                description="Taxable profits and corporation tax charge for this period."
                actionLabel="Download computation PDF"
                pending={downloadPending}
                onClick={onDownloadComputation}
                variant="document"
                emailSlot={emailComputation}
              />
            )}
            {onDownloadAccounts && (
              <PdfDownloadCard
                title="Year end accounts PDF"
                description="Practice review pack from your figures (not the CH filing copy)."
                actionLabel="Download accounts PDF"
                pending={downloadPending}
                onClick={onDownloadAccounts}
                variant="document"
                emailSlot={emailAccounts}
              />
            )}
          </div>
        </div>
      )}

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink">
        <input
          type="checkbox"
          className="mt-1"
          checked={reviewedPack}
          onChange={(e) => onReviewedPackChange(e.target.checked)}
        />
        <span>
          I have checked the{" "}
          {needsAccounts ? "Companies House preview" : "figures"}
          {needsCt ? ", CT600 PDF, and CT computation" : ""} and the numbers are
          correct.
        </span>
      </label>

      <FormErrorBanner error={error} />

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Edit details
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canProceed}
          onClick={onNext}
        >
          Proceed to submit
        </button>
      </div>
      {!canProceed && (
        <p className="text-sm text-ink-soft">
          {chPreviewError
            ? "Fix the Companies House preview error before submitting."
            : needsAccounts && !chPreviewHtml
              ? "Wait for the Companies House preview, then confirm you have reviewed it."
              : "Tick the review confirmation above before submitting."}
        </p>
      )}
    </div>
  );
}

function SelectCard({
  selected,
  title,
  blurb,
  onClick,
}: {
  selected: boolean;
  title: string;
  blurb: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border p-4 text-left transition ${
        selected
          ? "border-sea bg-sea/5 shadow-sm"
          : "border-line bg-white hover:border-sea/40"
      }`}
    >
      <p className="font-semibold text-ink">
        {selected ? "✓ " : ""}
        {title}
      </p>
      <p className="mt-1 text-sm text-ink-soft">{blurb}</p>
    </button>
  );
}

function InfoBanner({ children }: { children: ReactNode }) {
  return (
    <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-sm text-ink">
      {children}
    </div>
  );
}

function Collapsible({
  title,
  open,
  onToggle,
  tint,
  action,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  tint?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={`overflow-hidden rounded-2xl border ${
        tint ? "border-sea/25 bg-sea/5" : "border-line bg-white"
      }`}
    >
      <div className="flex items-center gap-3 border-b border-sea/30 px-5 py-4">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center justify-between text-left"
          onClick={onToggle}
          aria-expanded={open}
        >
          <span className="text-lg font-semibold text-ink">{title}</span>
          <span className="text-sea" aria-hidden>
            {open ? "▾" : "▸"}
          </span>
        </button>
        {action}
      </div>
      {open && <div className="px-5 pb-5 pt-4">{children}</div>}
    </section>
  );
}

function LastFiledAccountsCard({
  filing,
}: {
  filing: LastFiledAccounts | null;
}) {
  const [open, setOpen] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [previewError, setPreviewError] = useState<string | null>(null);

  const previewUrl = filing?.chPreviewUrl || filing?.localPreviewUrl || null;
  const isImage =
    !!previewUrl &&
    !filing?.chPreviewUrl &&
    !!filing?.localPreviewUrl?.match(/\.(png|jpe?g|webp)(\?|$)/i);

  useEffect(() => {
    if (!open || !filing?.chPreviewUrl) {
      if (open && filing?.localPreviewUrl) setPreviewStatus("ready");
      return;
    }
    let cancelled = false;
    setPreviewStatus("loading");
    setPreviewError(null);
    const checkUrl = `${filing.chPreviewUrl}${filing.chPreviewUrl.includes("?") ? "&" : "?"}check=1`;
    fetch(checkUrl, { credentials: "same-origin" })
      .then(async (res) => {
        if (cancelled) return;
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            (body && typeof body.error === "string" && body.error) ||
              `Could not load accounts (${res.status})`,
          );
        }
        setPreviewStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewStatus("error");
        setPreviewError(
          err instanceof Error ? err.message : "Could not load accounts document",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [open, filing?.chPreviewUrl, filing?.localPreviewUrl]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 flex w-full items-center justify-between gap-4 rounded-xl border border-line bg-sand/40 px-4 py-3 text-left transition hover:border-sea/40 hover:bg-sand/70"
      >
        <div>
          <p className="font-semibold text-ink">View last filed accounts</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {filing?.madeUpTo
              ? `Made up to ${formatPeriodLabel(filing.madeUpTo)}`
              : filing
                ? "Latest accounts on the Companies House register"
                : "Open when a prior filing is available"}
            {filing?.filedOn
              ? ` · filed ${formatPeriodLabel(filing.filedOn)}`
              : ""}
          </p>
        </div>
        <div className="relative shrink-0">
          <AccountsDocThumb pages={filing?.pages} />
          <span
            className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-sea text-white shadow"
            aria-hidden
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <circle
                cx="11"
                cy="11"
                r="6"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M16 16l4 4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </div>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
          role="presentation"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Last filed accounts"
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-sea">
                  Last filed accounts
                </p>
                <h3 className="mt-1 text-xl font-semibold text-ink">
                  {filing?.description ?? "Accounts filing"}
                </h3>
                <p className="mt-1 text-sm text-ink-soft">
                  {filing?.madeUpTo
                    ? `Period ended ${formatPeriodLabel(filing.madeUpTo)}`
                    : "Prior year accounts"}
                  {filing?.filedOn
                    ? ` · filed ${formatPeriodLabel(filing.filedOn)}`
                    : ""}
                  {filing?.chPreviewUrl ? " · from Companies House" : ""}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary shrink-0 px-3 text-sm"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="mt-5 min-h-0 flex-1 overflow-hidden rounded-xl border border-line bg-sand/40">
              {previewStatus === "loading" && (
                <div className="flex h-[70vh] min-h-[28rem] items-center justify-center p-6 text-sm text-ink-soft">
                  Loading accounts from Companies House…
                </div>
              )}
              {previewStatus === "error" && (
                <div className="space-y-3 p-6 text-center">
                  <AccountsDocThumb large pages={filing?.pages} />
                  <p className="text-sm text-danger">
                    {previewError ?? "Could not load the filed accounts PDF."}
                  </p>
                  <p className="text-sm text-ink-soft">
                    You can still open the filing on Companies House below.
                  </p>
                </div>
              )}
              {(previewStatus === "ready" ||
                (previewStatus === "idle" && isImage)) &&
                previewUrl &&
                isImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Last filed accounts preview"
                    className="mx-auto max-h-[70vh] bg-white"
                  />
                )}
              {previewStatus === "ready" && previewUrl && !isImage && (
                <AccountsPdfScrollViewer src={previewUrl} />
              )}
              {!previewUrl && previewStatus !== "loading" && (
                <div className="space-y-3 p-6 text-center">
                  <AccountsDocThumb large pages={filing?.pages} />
                  <p className="text-sm text-ink-soft">
                    No document is available to preview for this company yet.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {filing?.chPreviewUrl && (
                <a
                  href={filing.chPreviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary"
                >
                  Open PDF
                </a>
              )}
              {filing?.registerUrl && (
                <a
                  href={filing.registerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                >
                  Open filing on Companies House
                </a>
              )}
              {filing?.companyFilingHistoryUrl && (
                <a
                  href={filing.companyFilingHistoryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                >
                  All accounts filings
                </a>
              )}
              {!filing && (
                <p className="text-sm text-ink-soft">
                  No prior accounts filing found for this company yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function AccountsDocThumb({
  large,
  pages,
}: {
  large?: boolean;
  pages?: number | null;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded border border-line bg-white shadow-sm ${
        large ? "mx-auto aspect-[3/4] w-56" : "h-16 w-12"
      }`}
      aria-hidden
    >
      <div className="absolute inset-x-0 top-0 h-2 bg-sea/80" />
      <div className={`space-y-1.5 ${large ? "p-4 pt-5" : "p-1.5 pt-2.5"}`}>
        <div className="h-1 rounded bg-line" />
        <div className="h-1 w-4/5 rounded bg-line" />
        <div className="h-1 w-3/5 rounded bg-line" />
        {large && (
          <>
            <div className="mt-3 h-1 rounded bg-line" />
            <div className="h-1 w-5/6 rounded bg-line" />
            <div className="h-1 w-2/3 rounded bg-line" />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="h-8 rounded bg-sand" />
              <div className="h-8 rounded bg-sand" />
            </div>
          </>
        )}
      </div>
      {pages != null && pages > 0 && (
        <span
          className={`absolute bottom-1 right-1 rounded bg-ink/80 px-1 font-semibold text-white ${
            large ? "text-xs" : "text-[8px]"
          }`}
        >
          {pages}p
        </span>
      )}
    </div>
  );
}

function TwoYearTable({
  currentLabel,
  previousLabel,
  showPrevious = true,
  children,
}: {
  currentLabel: string;
  previousLabel: string;
  showPrevious?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table
        className={`w-full table-fixed border-collapse text-sm ${
          showPrevious
            ? "min-w-[36rem]"
            : "min-w-[20rem] [&_td:nth-child(3)]:hidden [&_th:nth-child(3)]:hidden"
        }`}
      >
        <colgroup>
          <col />
          <col className="w-[9.75rem]" />
          <col className="w-[9.75rem]" />
        </colgroup>
        <thead>
          <tr className="border-b border-line text-left text-ink-soft">
            <th className="py-2 pr-4 font-semibold">Category</th>
            <th className="w-[9.75rem] py-2 pl-3 pr-0 text-right font-semibold">
              {currentLabel}
            </th>
            <th className="w-[9.75rem] py-2 pl-3 pr-0 text-right font-semibold">
              {previousLabel}
            </th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function InputRow({
  label,
  current,
  previous,
  onCurrent,
  onPrevious,
  brackets,
}: {
  label: string;
  current: string;
  previous: string;
  onCurrent: (v: string) => void;
  onPrevious: (v: string) => void;
  brackets?: boolean;
}) {
  return (
    <tr className="border-b border-line/60">
      <td className="py-2 pr-4 text-ink">{label}</td>
      <td className="w-[9.75rem] py-1.5 pl-3 pr-0 align-middle">
        <MoneyInput value={current} onChange={onCurrent} brackets={brackets} />
      </td>
      <td className="w-[9.75rem] py-1.5 pl-3 pr-0 align-middle">
        <MoneyInput
          value={previous}
          onChange={onPrevious}
          brackets={brackets}
        />
      </td>
    </tr>
  );
}

function ComputedRow({
  label,
  current,
  previous,
  emphasis,
}: {
  label: string;
  current: string;
  previous: string;
  emphasis?: boolean;
}) {
  return (
    <tr className="border-b border-line/60 bg-sand/30">
      <td
        className={`py-2 pr-4 ${emphasis ? "font-semibold text-ink" : "text-ink"}`}
      >
        {label}
      </td>
      <td className="w-[9.75rem] py-2 pl-3 pr-0 align-middle">
        <AmountText value={current} emphasis={emphasis} />
      </td>
      <td className="w-[9.75rem] py-2 pl-3 pr-0 align-middle">
        <AmountText value={previous} emphasis={emphasis} />
      </td>
    </tr>
  );
}

function AmountText({
  value,
  emphasis,
}: {
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={`mono ml-auto w-full max-w-[9.25rem] px-2 text-right tabular-nums tracking-tight ${
        emphasis ? "font-semibold text-ink" : "text-ink"
      }`}
    >
      {value}
    </div>
  );
}

function MoneyInput({
  value,
  onChange,
  brackets,
}: {
  value: string;
  onChange: (v: string) => void;
  brackets?: boolean;
}) {
  return (
    <div
      className={`ml-auto flex w-full max-w-[9.25rem] items-center rounded-lg border border-line bg-white transition focus-within:border-sea focus-within:ring-2 focus-within:ring-sea/20 ${
        brackets ? "pl-1.5 pr-1.5" : "px-2"
      }`}
    >
      {brackets ? (
        <span
          className="shrink-0 select-none font-mono text-sm leading-none text-ink-soft"
          aria-hidden
        >
          (
        </span>
      ) : null}
      <input
        className="min-w-0 flex-1 border-0 bg-transparent py-2 text-right font-mono text-sm tabular-nums tracking-tight text-ink outline-none placeholder:text-ink-soft/40"
        inputMode="decimal"
        value={value}
        placeholder=""
        onChange={(e) => onChange(e.target.value.replace(/[^\d.-]/g, ""))}
        aria-label={brackets ? "Amount (shown as a deduction)" : undefined}
      />
      {brackets ? (
        <span
          className="shrink-0 select-none font-mono text-sm leading-none text-ink-soft"
          aria-hidden
        >
          )
        </span>
      ) : null}
    </div>
  );
}

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input mono bg-sand/40" value={value} readOnly />
    </div>
  );
}
