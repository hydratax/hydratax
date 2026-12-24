"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type {
  PriorStatementFigures,
  StatementAmount,
  YearEndAccountsDraft,
} from "@/server/accounts/year-end-from-bank";
import {
  EMPTY_COMPARATIVES,
  priorGrossProfit,
  priorProfitAfterTax,
  priorProfitBeforeTax,
  type PriorYearComparatives,
} from "@/lib/accounting-periods";
import { saveAccountsComparatives } from "@/server/actions/accounts-comparatives";
import { PRIOR_COMPARATIVES_EVENT } from "@/components/forms/prior-year-accounts-upload-button";
import { NOTE8_KEYS } from "@/lib/bank-categories";
import { computeTaxChargePence } from "@/server/hmrc/ct600/tax-charge";
import type { BankLedger } from "@/lib/bank-ledger";
import {
  DEP_METHOD_LABELS,
  DEP_POLICY_EVENT,
  loadDepPolicy,
  saveDepPolicy,
  type AssetClassKey,
  type DepMethod,
} from "@/lib/depreciation-policy";

function gbp(pence: number) {
  const roundedPounds = Math.round(pence / 100);
  const absFormatted = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.abs(roundedPounds));
  return roundedPounds < 0 ? `(${absFormatted})` : absFormatted;
}

function penceToInput(n: number | null | undefined): string {
  if (n == null) return "";
  return (n / 100).toFixed(2);
}

function inputToPence(raw: string): number | null {
  const t = raw.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/**
 * Effortless GBP money input: lets the user type freely without cursor jumping
 * or fighting `.00`, updates pence live on every keystroke, and formats on blur.
 */
function MoneyInput({
  pence,
  onChangePence,
  ariaLabel,
  allowNegative = false,
  className = "input figures ml-auto w-full max-w-[7.25rem] py-1 text-right text-xs",
}: {
  pence: number | null | undefined;
  onChangePence: (next: number | null) => void;
  ariaLabel: string;
  allowNegative?: boolean;
  className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState("");

  const display = focused
    ? draft
    : pence != null && pence !== 0
      ? (pence / 100).toFixed(2)
      : "";

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      className={className}
      value={display}
      placeholder="0"
      onFocus={(e) => {
        setFocused(true);
        const init =
          pence != null && pence !== 0
            ? String(Number((pence / 100).toFixed(2)))
            : "";
        setDraft(init);
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (!raw.trim()) {
          onChangePence(0);
          return;
        }
        const parsed = inputToPence(raw);
        if (parsed !== null) {
          onChangePence(allowNegative ? parsed : Math.max(0, parsed));
        }
      }}
      onBlur={() => {
        setFocused(false);
      }}
    />
  );
}

function cell(amount: StatementAmount, negate = false) {
  if (amount === null) {
    return <td className="figures py-2 text-right text-ink-soft">–</td>;
  }
  const value = negate && amount !== 0 ? -amount : amount;
  return (
    <td className="figures py-2 text-right tabular-nums">{gbp(value)}</td>
  );
}

function yearShort(iso: string) {
  return iso.slice(0, 4);
}

type AssetClassInputs = {
  costBfPence: number;
  additionsPence: number;
  depBfPence: number;
  method: DepMethod;
  ratePercent: number;
};

type TangibleAssetState = Record<AssetClassKey, AssetClassInputs>;

const ASSET_CLASSES: Array<{ key: AssetClassKey; label: string }> = [
  { key: "fixtures", label: "Fixtures" },
  { key: "motor", label: "Motor" },
  { key: "plant", label: "Plant" },
  { key: "freehold", label: "Freehold" },
];

function computeAssetClassNumbers(a: AssetClassInputs) {
  const costCf = Math.max(0, a.costBfPence) + Math.max(0, a.additionsPence);
  const depBf = Math.min(costCf, Math.max(0, a.depBfPence));
  const openingNbv = Math.max(0, costCf - depBf);
  const rate = Math.max(0, Math.min(100, a.ratePercent)) / 100;

  let depCharge = 0;
  if (a.method === "straight_line") {
    depCharge = Math.round(costCf * rate);
  } else if (a.method === "reducing_balance") {
    depCharge = Math.round(openingNbv * rate);
  } else if (a.method === "double_declining") {
    const doubleRate = Math.min(1, rate * 2);
    depCharge = Math.round(openingNbv * doubleRate);
  } else {
    depCharge = 0;
  }

  // Standard GAAP guard: depreciation never pushes NBV below £0
  depCharge = Math.min(openingNbv, Math.max(0, depCharge));
  const depCf = depBf + depCharge;
  const nbvCf = Math.max(0, costCf - depCf);
  return { costBf: a.costBfPence, additions: a.additionsPence, costCf, depBf, depCharge, depCf, nbvCf };
}

function defaultTangibleState(draft: YearEndAccountsDraft): TangibleAssetState {
  const n1 = draft.note1;
  return {
    fixtures: {
      costBfPence: n1?.fixtures.costBroughtForwardPence ?? 0,
      additionsPence: n1?.fixtures.additionsPence ?? 0,
      depBfPence: n1?.fixtures.depBroughtForwardPence ?? 0,
      method: "straight_line",
      ratePercent: 20,
    },
    motor: {
      costBfPence: n1?.motor.costBroughtForwardPence ?? 0,
      additionsPence: n1?.motor.additionsPence ?? 0,
      depBfPence: n1?.motor.depBroughtForwardPence ?? 0,
      method: "reducing_balance",
      ratePercent: 25,
    },
    plant: {
      costBfPence: n1?.plant.costBroughtForwardPence ?? 0,
      additionsPence: n1?.plant.additionsPence ?? 0,
      depBfPence: n1?.plant.depBroughtForwardPence ?? 0,
      method: "reducing_balance",
      ratePercent: 20,
    },
    freehold: {
      costBfPence: n1?.freehold.costBroughtForwardPence ?? 0,
      additionsPence: n1?.freehold.additionsPence ?? 0,
      depBfPence: n1?.freehold.depBroughtForwardPence ?? 0,
      method: "none",
      ratePercent: 0,
    },
  };
}

type IntangibleClassKey = "goodwill" | "software" | "licences" | "development";

type IntangibleAssetState = Record<IntangibleClassKey, AssetClassInputs>;

const INTANGIBLE_CLASSES: Array<{ key: IntangibleClassKey; label: string }> = [
  { key: "goodwill", label: "Goodwill" },
  { key: "software", label: "Software & IP" },
  { key: "licences", label: "Licences" },
  { key: "development", label: "Development" },
];

function defaultIntangibleState(): IntangibleAssetState {
  // FRS 102 Section 18/19 defaults: straight-line amortisation over useful life
  // (Goodwill max 10 yrs = 10%, Software 5 yrs = 20%, Licences 5 yrs = 20%, Dev 5 yrs = 20%)
  return {
    goodwill: {
      costBfPence: 0,
      additionsPence: 0,
      depBfPence: 0,
      method: "straight_line",
      ratePercent: 10,
    },
    software: {
      costBfPence: 0,
      additionsPence: 0,
      depBfPence: 0,
      method: "straight_line",
      ratePercent: 20,
    },
    licences: {
      costBfPence: 0,
      additionsPence: 0,
      depBfPence: 0,
      method: "straight_line",
      ratePercent: 20,
    },
    development: {
      costBfPence: 0,
      additionsPence: 0,
      depBfPence: 0,
      method: "straight_line",
      ratePercent: 20,
    },
  };
}

type CustomNoteRow = {
  id: string;
  label: string;
  currentPence: number;
  priorPence: number;
};

type Props = {
  clientId?: string;
  draft: YearEndAccountsDraft;
  companyName?: string;
  showPriorYear?: boolean;
  prior?: PriorStatementFigures | null;
  initialComparatives?: PriorYearComparatives | null;
  ledger?: BankLedger | null;
};

export function AccountsPackStatements({
  clientId,
  draft,
  companyName,
  showPriorYear = true,
  prior = null,
  initialComparatives = null,
  ledger = null,
}: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editingCard, setEditingCard] = useState<
    "bs" | "pl" | "note2" | "note3" | "note4" | "note8" | null
  >(null);
  const [comps, setComps] = useState<PriorYearComparatives>(
    initialComparatives ?? EMPTY_COMPARATIVES,
  );
  useEffect(() => {
    if (initialComparatives) {
      setComps(initialComparatives);
    }
  }, [initialComparatives]);

  useEffect(() => {
    if (typeof window === "undefined" || !clientId) return;
    const onUpdated = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          clientId?: string;
          comparatives?: PriorYearComparatives;
        }>
      ).detail;
      if (!detail?.comparatives) return;
      if (detail.clientId && detail.clientId !== clientId) return;
      setComps(detail.comparatives);
    };
    window.addEventListener(PRIOR_COMPARATIVES_EVENT, onUpdated);
    return () =>
      window.removeEventListener(PRIOR_COMPARATIVES_EVENT, onUpdated);
  }, [clientId]);
  const note1StorageKey = clientId
    ? `hydratax:note1:${clientId}:${draft.periodStart}:${draft.periodEnd}`
    : null;
  const [note1Edit, setNote1Edit] = useState(false);
  const [depRulesOpen, setDepRulesOpen] = useState(false);
  const [assetsState, setAssetsState] = useState<TangibleAssetState>(() =>
    defaultTangibleState(draft),
  );

  // Hydrate Note 1 saved overrides after mount to avoid SSR hydration mismatch
  useEffect(() => {
    if (!note1StorageKey) return;
    try {
      const raw = window.localStorage.getItem(note1StorageKey);
      if (!raw) return;
      const base = defaultTangibleState(draft);
      const saved = JSON.parse(raw) as Partial<TangibleAssetState>;
      const merged = { ...base, ...saved };
      for (const { key } of ASSET_CLASSES) {
        if (base[key].costBfPence > 0 || base[key].additionsPence > 0) {
          merged[key] = {
            ...merged[key],
            costBfPence: base[key].costBfPence,
            additionsPence: base[key].additionsPence,
            depBfPence: base[key].depBfPence,
          };
        }
      }
      setAssetsState(merged);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note1StorageKey]);

  const prevDraftNote1SigRef = useRef<string>("");

  // Sync Note 1 whenever the user adds, edits, or clears assets in Assets & capital allowances
  useEffect(() => {
    const base = defaultTangibleState(draft);
    const sig = ASSET_CLASSES.map(
      ({ key }) =>
        `${base[key].costBfPence}:${base[key].additionsPence}:${base[key].depBfPence}`,
    ).join("|");
    if (sig === prevDraftNote1SigRef.current) return;
    const hadPrevious = prevDraftNote1SigRef.current !== "";
    prevDraftNote1SigRef.current = sig;

    const hasSavedOverride = (() => {
      if (typeof window === "undefined" || !note1StorageKey) return false;
      try {
        return Boolean(window.localStorage.getItem(note1StorageKey));
      } catch {
        return false;
      }
    })();

    setAssetsState((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const { key } of ASSET_CLASSES) {
        const b = base[key];
        const p = prev[key];
        const priorClass = comps.priorNote1?.[key];
        if (b.costBfPence > 0 || b.additionsPence > 0 || b.depBfPence > 0) {
          if (
            p.costBfPence !== b.costBfPence ||
            p.additionsPence !== b.additionsPence ||
            p.depBfPence !== b.depBfPence
          ) {
            next[key] = {
              ...p,
              costBfPence: b.costBfPence,
              additionsPence: b.additionsPence,
              depBfPence: b.depBfPence,
            };
            changed = true;
          }
        } else if (hadPrevious && !hasSavedOverride) {
          // Ledger assets were cleared/deleted: fall back cleanly to prior-year Note 1 (or £0)
          const targetCostBf = priorClass?.costCfPence ?? 0;
          const targetDepBf = priorClass?.depCfPence ?? 0;
          if (
            p.costBfPence !== targetCostBf ||
            p.additionsPence !== 0 ||
            p.depBfPence !== targetDepBf
          ) {
            next[key] = {
              ...p,
              costBfPence: targetCostBf,
              additionsPence: 0,
              depBfPence: targetDepBf,
            };
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [draft, comps.priorNote1, note1StorageKey]);

  // Custom user-added categories in Note 2 (Debtors) and Note 3 (Creditors within one year)
  const customNote2Key = clientId
    ? `hydratax:note2-custom:${clientId}:${draft.periodStart}:${draft.periodEnd}`
    : null;
  const customNote3Key = clientId
    ? `hydratax:note3-custom:${clientId}:${draft.periodStart}:${draft.periodEnd}`
    : null;
  const [customDebtors, setCustomDebtors] = useState<CustomNoteRow[]>([]);
  const [customCreditors, setCustomCreditors] = useState<CustomNoteRow[]>([]);

  useEffect(() => {
    if (customNote2Key) {
      try {
        const raw = window.localStorage.getItem(customNote2Key);
        setCustomDebtors(raw ? (JSON.parse(raw) as CustomNoteRow[]) : []);
      } catch {
        setCustomDebtors([]);
      }
    }
    if (customNote3Key) {
      try {
        const raw = window.localStorage.getItem(customNote3Key);
        setCustomCreditors(raw ? (JSON.parse(raw) as CustomNoteRow[]) : []);
      } catch {
        setCustomCreditors([]);
      }
    }
  }, [customNote2Key, customNote3Key]);
  const [newDebtorLabel, setNewDebtorLabel] = useState("");
  const [addingDebtor, setAddingDebtor] = useState(false);
  const [newCreditorLabel, setNewCreditorLabel] = useState("");
  const [addingCreditor, setAddingCreditor] = useState(false);
  const allocatedCreditorsKey = clientId
    ? `hydratax:note3-allocated:${clientId}:${draft.periodStart}:${draft.periodEnd}`
    : null;
  const [allocatedCreditors, setAllocatedCreditors] = useState<
    Array<{ label: string; amountPence: number; target: string }>
  >([]);

  useEffect(() => {
    if (typeof window === "undefined" || !allocatedCreditorsKey) return;
    const load = () => {
      try {
        const raw = window.localStorage.getItem(allocatedCreditorsKey);
        setAllocatedCreditors(raw ? JSON.parse(raw) : []);
      } catch {
        setAllocatedCreditors([]);
      }
    };
    load();
    window.addEventListener("hydratax:note3-allocated-changed", load);
    return () =>
      window.removeEventListener("hydratax:note3-allocated-changed", load);
  }, [allocatedCreditorsKey]);

  function saveCustomDebtors(next: CustomNoteRow[]) {
    setCustomDebtors(next);
    if (typeof window !== "undefined" && customNote2Key) {
      try {
        window.localStorage.setItem(customNote2Key, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  }

  function saveCustomCreditors(next: CustomNoteRow[]) {
    setCustomCreditors(next);
    if (typeof window !== "undefined" && customNote3Key) {
      try {
        window.localStorage.setItem(customNote3Key, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  }

  // Sync Note 1 brought-forward Cost & Accumulated Depreciation from uploaded / brought-forward prior accounts
  useEffect(() => {
    const p1 = comps.priorNote1;
    if (!p1) return;
    setAssetsState((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const { key } of ASSET_CLASSES) {
        const priorClass = p1[key];
        if (!priorClass) continue;
        if (
          prev[key].costBfPence === 0 &&
          prev[key].depBfPence === 0 &&
          (priorClass.costCfPence > 0 || priorClass.depCfPence > 0)
        ) {
          next[key] = {
            ...prev[key],
            costBfPence: priorClass.costCfPence,
            depBfPence: priorClass.depCfPence,
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [comps.priorNote1]);
  // Sync Note 1 depreciation rules with shared policy (Assets & capital allowances tab)
  useEffect(() => {
    if (!clientId) return;
    const syncPolicy = () => {
      const policy = loadDepPolicy(clientId);
      setAssetsState((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const { key } of ASSET_CLASSES) {
          if (
            prev[key].method !== policy[key].method ||
            prev[key].ratePercent !== policy[key].ratePercent
          ) {
            next[key] = {
              ...prev[key],
              method: policy[key].method,
              ratePercent: policy[key].ratePercent,
            };
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };
    syncPolicy();
    window.addEventListener(DEP_POLICY_EVENT, syncPolicy);
    return () => window.removeEventListener(DEP_POLICY_EVENT, syncPolicy);
  }, [clientId]);

  function updateAssetClass(
    key: AssetClassKey,
    patch: Partial<AssetClassInputs>,
  ) {
    setAssetsState((prev) => {
      const next = { ...prev, [key]: { ...prev[key], ...patch } };
      if (typeof window !== "undefined" && note1StorageKey) {
        try {
          window.localStorage.setItem(note1StorageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      if (patch.method !== undefined || patch.ratePercent !== undefined) {
        saveDepPolicy(clientId, {
          fixtures: {
            method: next.fixtures.method,
            ratePercent: next.fixtures.ratePercent,
          },
          motor: {
            method: next.motor.method,
            ratePercent: next.motor.ratePercent,
          },
          plant: {
            method: next.plant.method,
            ratePercent: next.plant.ratePercent,
          },
          freehold: {
            method: next.freehold.method,
            ratePercent: next.freehold.ratePercent,
          },
        });
      }
      return next;
    });
  }

  const computedAssets = {
    fixtures: computeAssetClassNumbers(assetsState.fixtures),
    motor: computeAssetClassNumbers(assetsState.motor),
    plant: computeAssetClassNumbers(assetsState.plant),
    freehold: computeAssetClassNumbers(assetsState.freehold),
  };
  const computedTotal = ASSET_CLASSES.reduce(
    (acc, { key }) => {
      const c = computedAssets[key];
      return {
        costBf: acc.costBf + c.costBf,
        additions: acc.additions + c.additions,
        costCf: acc.costCf + c.costCf,
        depBf: acc.depBf + c.depBf,
        depCharge: acc.depCharge + c.depCharge,
        depCf: acc.depCf + c.depCf,
        nbvCf: acc.nbvCf + c.nbvCf,
      };
    },
    {
      costBf: 0,
      additions: 0,
      costCf: 0,
      depBf: 0,
      depCharge: 0,
      depCf: 0,
      nbvCf: 0,
    },
  );

  const note1bStorageKey = clientId
    ? `hydratax:note1b:${clientId}:${draft.periodStart}:${draft.periodEnd}`
    : null;
  const [note1bEdit, setNote1bEdit] = useState(false);
  const [amortRulesOpen, setAmortRulesOpen] = useState(false);
  const [intangiblesState, setIntangiblesState] =
    useState<IntangibleAssetState>(() => defaultIntangibleState());

  useEffect(() => {
    if (!note1bStorageKey) return;
    try {
      const raw = window.localStorage.getItem(note1bStorageKey);
      if (raw) {
        setIntangiblesState({
          ...defaultIntangibleState(),
          ...(JSON.parse(raw) as Partial<IntangibleAssetState>),
        });
      }
    } catch {
      /* ignore */
    }
  }, [note1bStorageKey]);

  function updateIntangibleClass(
    key: IntangibleClassKey,
    patch: Partial<AssetClassInputs>,
  ) {
    setIntangiblesState((prev) => {
      const next = { ...prev, [key]: { ...prev[key], ...patch } };
      if (typeof window !== "undefined" && note1bStorageKey) {
        try {
          window.localStorage.setItem(note1bStorageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  }

  const computedIntangibles = {
    goodwill: computeAssetClassNumbers(intangiblesState.goodwill),
    software: computeAssetClassNumbers(intangiblesState.software),
    licences: computeAssetClassNumbers(intangiblesState.licences),
    development: computeAssetClassNumbers(intangiblesState.development),
  };
  const computedIntangibleTotal = INTANGIBLE_CLASSES.reduce(
    (acc, { key }) => {
      const c = computedIntangibles[key];
      return {
        costBf: acc.costBf + c.costBf,
        additions: acc.additions + c.additions,
        costCf: acc.costCf + c.costCf,
        depBf: acc.depBf + c.depBf,
        depCharge: acc.depCharge + c.depCharge,
        depCf: acc.depCf + c.depCf,
        nbvCf: acc.nbvCf + c.nbvCf,
      };
    },
    {
      costBf: 0,
      additions: 0,
      costCf: 0,
      depBf: 0,
      depCharge: 0,
      depCf: 0,
      nbvCf: 0,
    },
  );

  const canEditPrior = Boolean(clientId && showPriorYear);
  const y = yearShort(draft.periodEnd);
  const py = String(Number(y) - 1);
  const cols = showPriorYear ? 4 : 3;
  const customExpenseRows = Object.entries(draft.customExpensesPence).sort(
    ([a], [b]) => a.localeCompare(b),
  );

  useEffect(() => {
    if (typeof window === "undefined" || !clientId) return;
    const onCleared = (ev: Event) => {
      const detail = (ev as CustomEvent<{ clientId?: string }>).detail;
      if (detail?.clientId && detail.clientId !== clientId) return;
      // Reset immediately to pure prior-year Note 1 opening balances (or £0) —
      // never from stale pre-refresh `draft.note1`.
      setAssetsState((prev) => {
        const next = { ...prev };
        for (const { key } of ASSET_CLASSES) {
          const priorClass = comps.priorNote1?.[key];
          next[key] = {
            ...prev[key],
            costBfPence: priorClass?.costCfPence ?? 0,
            additionsPence: 0,
            depBfPence: priorClass?.depCfPence ?? 0,
          };
        }
        return next;
      });
      setIntangiblesState(defaultIntangibleState());
      setCustomDebtors([]);
      setCustomCreditors([]);
      setAllocatedCreditors([]);
    };
    window.addEventListener("hydratax:manual-entries-cleared", onCleared);
    return () =>
      window.removeEventListener("hydratax:manual-entries-cleared", onCleared);
  }, [clientId, comps.priorNote1]);

  // Live prior-year & rolled-forward Note 2 / Note 3 / Note 4 calculations
  const settlements = draft.settlements ?? {
    vatPaidPence: 0,
    vatRefundPence: 0,
    payePaidPence: 0,
    ctPaidPence: 0,
    loanRepaidPence: 0,
    loanAdvancedPence: 0,
    tradeCreditorsPaidPence: 0,
    otherCreditorsPaidPence: 0,
    tradeDebtorsReceivedPence: 0,
    otherDebtorsReceivedPence: 0,
    drawingsNetOutflowPence: 0,
    transfersNetOutflowPence: 0,
    tradeDebtorsFromQueriesPence: 0,
  };

  // Note 2 — Debtors (prior-year opening balance rolls forward into current year)
  const hasNote2Breakdown =
    comps.priorTradeDebtorsPence != null ||
    comps.priorTaxDebtorsPence != null ||
    comps.priorOtherDebtorsDetailPence != null;
  const priorTradeDeb = comps.priorTradeDebtorsPence ?? 0;
  const priorTaxDeb = comps.priorTaxDebtorsPence ?? 0;
  // Reconcile Note 2 to Balance Sheet total so unallocated residual (e.g. unpaid share capital) is never dropped
  const rawPriorOtherDeb = hasNote2Breakdown
    ? (comps.priorOtherDebtorsDetailPence ?? 0)
    : (comps.otherDebtorsPence ?? 0);
  const note2UnallocatedDiff =
    hasNote2Breakdown && comps.otherDebtorsPence != null
      ? Math.max(
          0,
          comps.otherDebtorsPence -
            (priorTradeDeb + priorTaxDeb + rawPriorOtherDeb),
        )
      : 0;
  const priorOtherDeb = rawPriorOtherDeb + note2UnallocatedDiff;
  const priorDebtorsTotal = hasNote2Breakdown
    ? priorTradeDeb + priorTaxDeb + priorOtherDeb
    : comps.otherDebtorsPence;

  // Note 3 — Creditors within one year (prior-year opening balance rolls forward less allocated payments)
  const hasNote3Breakdown =
    comps.priorTradeCreditorsPence != null ||
    comps.priorCtCreditorPence != null ||
    comps.priorVatCreditorPence != null ||
    comps.priorPayeCreditorPence != null ||
    comps.priorOtherCreditorsPence != null;
  const priorTradeCred = comps.priorTradeCreditorsPence ?? 0;
  const priorCtCred = comps.priorCtCreditorPence ?? 0;
  const priorVatCred = comps.priorVatCreditorPence ?? 0;
  const priorPayeCred = comps.priorPayeCreditorPence ?? 0;
  // Reconcile Note 3 to Balance Sheet total so accruals/accountancy not broken out separately are never dropped
  const rawPriorOtherCred = hasNote3Breakdown
    ? (comps.priorOtherCreditorsPence ?? 0)
    : (comps.creditorsWithinOneYearPence ?? 0);
  const note3UnallocatedDiff =
    hasNote3Breakdown && comps.creditorsWithinOneYearPence != null
      ? Math.max(
          0,
          comps.creditorsWithinOneYearPence -
            (priorTradeCred +
              priorCtCred +
              priorVatCred +
              priorPayeCred +
              rawPriorOtherCred),
        )
      : 0;
  const priorOtherCred = rawPriorOtherCred + note3UnallocatedDiff;
  const priorCredWithinTotal = hasNote3Breakdown
    ? priorTradeCred +
      priorCtCred +
      priorVatCred +
      priorPayeCred +
      priorOtherCred
    : comps.creditorsWithinOneYearPence;

  // Note 4 — Creditors after one year (prior-year opening balance rolls forward less loan repayments)
  const hasNote4Breakdown =
    comps.priorBankLoansPence != null ||
    comps.priorDirectorsLoanPence != null ||
    comps.priorOtherLongTermCreditorsPence != null;
  const priorBankLoans = hasNote4Breakdown
    ? (comps.priorBankLoansPence ?? 0)
    : (comps.creditorsAfterOneYearPence ?? 0);
  const priorDirectorsLoan = comps.priorDirectorsLoanPence ?? 0;
  const rawPriorOtherLt = comps.priorOtherLongTermCreditorsPence ?? 0;
  const note4UnallocatedDiff =
    hasNote4Breakdown && comps.creditorsAfterOneYearPence != null
      ? Math.max(
          0,
          comps.creditorsAfterOneYearPence -
            (priorBankLoans + priorDirectorsLoan + rawPriorOtherLt),
        )
      : 0;
  const priorOtherLt = rawPriorOtherLt + note4UnallocatedDiff;
  const priorCredAfterTotal = hasNote4Breakdown
    ? priorBankLoans + priorDirectorsLoan + priorOtherLt
    : comps.creditorsAfterOneYearPence;

  // True double-entry effect of Note 1 (Depreciation) & Note 1b (Amortisation)
  // Dr Depreciation / Amortisation (Note 8 → P&L Admin expenses → reduces PBT, PAT, Retained earnings)
  // Cr Accumulated depreciation / amortisation (reduces Fixed Assets NBV on Balance Sheet)
  const hasAssetScheduleValues =
    computedTotal.costCf > 0 || computedIntangibleTotal.costCf > 0;
  const curFixedAssets = hasAssetScheduleValues
    ? computedTotal.nbvCf + computedIntangibleTotal.nbvCf
    : (draft.balanceSheet.fixedAssetsPence ?? comps.fixedAssetsPence ?? (draft.lineCount > 0 ? 0 : null));
  const curDepNote8 = Math.max(draft.note8.depreciation, computedTotal.depCharge);
  const curAmortNote8 = computedIntangibleTotal.depCharge;
  const extraDepAndAmort =
    Math.max(0, curDepNote8 - draft.note8.depreciation) + curAmortNote8;
  const curAdminExpenses = draft.adminExpensesPence + extraDepAndAmort;
  const curProfitBeforeTax = draft.grossProfitPence - curAdminExpenses;
  const curTaxation = computeTaxChargePence(curProfitBeforeTax);
  const curProfitAfterTax = curProfitBeforeTax - curTaxation;

  // Double-entry settlement maths: any payment exceeding an opening creditor becomes a prepayment/debtor
  // (never lost to clamping!) so Assets = Capital & Reserves stays exact to the penny.
  const hasLedgerCreditors = (ledger?.creditors.length ?? 0) > 0;
  const baseTradeCred = hasLedgerCreditors
    ? (draft.note2?.creditorsWithin.trade ?? 0)
    : 0;
  const ledgerCtCred = hasLedgerCreditors
    ? (draft.note2?.creditorsWithin.corporation_tax ?? 0)
    : 0;
  const baseCtCred = ledgerCtCred > 0 ? ledgerCtCred : curTaxation;
  const baseVatCred = hasLedgerCreditors
    ? (draft.note2?.creditorsWithin.vat ?? 0)
    : 0;
  const basePayeCred = hasLedgerCreditors
    ? (draft.note2?.creditorsWithin.paye ?? 0)
    : 0;
  const baseOtherCred = hasLedgerCreditors
    ? (draft.note2?.creditorsWithin.accountancy ?? 0) +
      (draft.note2?.creditorsWithin.accruals ?? 0) +
      (draft.note2?.creditorsWithin.bank_overdraft ?? 0) +
      (draft.note2?.creditorsWithin.other ?? 0)
    : 0;

  const rawTradeCred = baseTradeCred + priorTradeCred - settlements.tradeCreditorsPaidPence;
  const rawCtCred = baseCtCred + priorCtCred - settlements.ctPaidPence;
  const rawVatCred = baseVatCred + priorVatCred - settlements.vatPaidPence;
  const rawPayeCred = basePayeCred + priorPayeCred - settlements.payePaidPence;
  const rawOtherCred = baseOtherCred + priorOtherCred - settlements.otherCreditorsPaidPence;
  const rawBankLoans =
    priorBankLoans + settlements.loanAdvancedPence - settlements.loanRepaidPence;

  const curTradeCred = Math.max(0, rawTradeCred);
  const curCtCred = Math.max(0, rawCtCred);
  const curVatCred = Math.max(0, rawVatCred);
  const curPayeCred = Math.max(0, rawPayeCred);
  const curOtherCred = Math.max(0, rawOtherCred);
  const curBankLoans = Math.max(0, rawBankLoans);

  // Overpaid creditors / loans flip cleanly into Debtors (double-entry conservation)
  const excessTaxPaidDebtor =
    Math.max(0, -rawCtCred) + Math.max(0, -rawVatCred) + Math.max(0, -rawPayeCred);
  const excessTradeOtherLoanDebtor =
    Math.max(0, -rawTradeCred) +
    Math.max(0, -rawOtherCred) +
    Math.max(0, -rawBankLoans);

  const hasLedgerDebtors = (ledger?.debtors.length ?? 0) > 0;
  const baseTradeDeb = hasLedgerDebtors
    ? (draft.note2?.debtors.trade ?? 0)
    : settlements.tradeDebtorsFromQueriesPence;
  const baseTaxDeb = hasLedgerDebtors
    ? (draft.note2?.debtors.vat ?? 0) +
      (draft.note2?.debtors.paye ?? 0) +
      (draft.note2?.debtors.tax ?? 0)
    : 0;
  const netDandTOutflow =
    settlements.drawingsNetOutflowPence + settlements.transfersNetOutflowPence;
  const baseOtherDeb =
    (hasLedgerDebtors ? (draft.note2?.debtors.other ?? 0) : 0) +
    Math.max(0, netDandTOutflow);
  const netDandTInflowCreditor = Math.max(0, -netDandTOutflow);

  const rawTradeDeb =
    baseTradeDeb + priorTradeDeb - settlements.tradeDebtorsReceivedPence;
  const rawTaxDeb =
    baseTaxDeb + priorTaxDeb + excessTaxPaidDebtor - settlements.vatRefundPence;
  const rawOtherDeb =
    baseOtherDeb +
    priorOtherDeb +
    excessTradeOtherLoanDebtor -
    settlements.otherDebtorsReceivedPence;

  const curTradeDeb = Math.max(0, rawTradeDeb);
  const curTaxDeb = Math.max(0, rawTaxDeb);
  const curOtherDeb = Math.max(0, rawOtherDeb);
  // Excess debtor receipts beyond opening debtor balance sit as customer advances / other creditors
  const excessDebtorReceiptsCreditor =
    Math.max(0, -rawTradeDeb) +
    Math.max(0, -rawTaxDeb) +
    Math.max(0, -rawOtherDeb);

  const customDebtorsCurTotal = customDebtors.reduce(
    (s, r) => s + r.currentPence + r.priorPence,
    0,
  );
  const customDebtorsPriorTotal = customDebtors.reduce(
    (s, r) => s + r.priorPence,
    0,
  );
  const unpaidShareDebtor = hasLedgerDebtors
    ? (draft.note2?.debtors.unpaid_share_capital ?? 0)
    : 0;
  const curDebtorsTotal =
    curTradeDeb +
    curTaxDeb +
    curOtherDeb +
    customDebtorsCurTotal +
    unpaidShareDebtor;

  const customCreditorsCurTotal = customCreditors.reduce(
    (s, r) => s + r.currentPence + r.priorPence,
    0,
  );
  const customCreditorsPriorTotal = customCreditors.reduce(
    (s, r) => s + r.priorPence,
    0,
  );
  const curOtherCredWithExcess =
    curOtherCred + excessDebtorReceiptsCreditor + netDandTInflowCreditor;
  const curCredWithinTotal =
    curTradeCred +
    curCtCred +
    curVatCred +
    curPayeCred +
    curOtherCredWithExcess +
    customCreditorsCurTotal;

  const hasLedgerLoansOrMortgages =
    (ledger?.loans.length ?? 0) > 0 || (ledger?.properties.length ?? 0) > 0;
  const baseOtherLt = hasLedgerLoansOrMortgages
    ? (draft.note2?.creditorsAfterOneYearPence ?? 0)
    : 0;
  const curDirectorsLoan = priorDirectorsLoan;
  const curOtherLt = baseOtherLt + priorOtherLt;
  const curCredAfterTotal =
    curBankLoans + curDirectorsLoan + curOtherLt;

  const curRetainedBf =
    draft.retainedBroughtForwardPence ??
    comps.profitAndLossReservePence ??
    (draft.lineCount > 0 ? 0 : null);
  const curRetainedCf =
    curRetainedBf === null
      ? draft.retainedCarriedForwardPence
      : curRetainedBf + curProfitAfterTax - draft.dividendsPence;

  // Live current-year Balance Sheet subtotals synced with Note 1/1b/2/3/4
  const curCash =
    draft.balanceSheet.cashAtBankPence ??
    (comps.cashAtBankPence != null
      ? comps.cashAtBankPence + draft.cashMovementPence
      : draft.lineCount > 0
        ? draft.cashMovementPence
        : null);
  const curShareCapital =
    draft.balanceSheet.shareCapitalPence ??
    comps.shareCapitalPence ??
    (draft.lineCount > 0 ? 0 : null);
  const curNetCurrent =
    curCash === null
      ? draft.balanceSheet.netCurrentAssetsPence
      : curDebtorsTotal + curCash - curCredWithinTotal;
  const curTotalNetAssets =
    curNetCurrent === null
      ? draft.balanceSheet.totalNetAssetsPence
      : (curFixedAssets ?? 0) + curNetCurrent - (curCredAfterTotal ?? 0);
  const curTotalEquity =
    curShareCapital === null && curRetainedCf === null
      ? null
      : (curShareCapital ?? 0) + (curRetainedCf ?? 0);
  const bsDiffPence =
    curTotalNetAssets != null && curTotalEquity != null
      ? curTotalNetAssets - curTotalEquity
      : null;
  const pyTotalEquity =
    comps.shareCapitalPence == null && comps.profitAndLossReservePence == null
      ? null
      : (comps.shareCapitalPence ?? 0) + (comps.profitAndLossReservePence ?? 0);

  function updateNote2Prior(
    field:
      | "priorTradeDebtorsPence"
      | "priorTaxDebtorsPence"
      | "priorOtherDebtorsDetailPence",
    val: number | null,
  ) {
    setComps((prev) => {
      const next = { ...prev, [field]: val };
      const sum =
        (next.priorTradeDebtorsPence ?? 0) +
        (next.priorTaxDebtorsPence ?? 0) +
        (next.priorOtherDebtorsDetailPence ?? 0);
      return { ...next, otherDebtorsPence: sum };
    });
  }

  function updateNote3Prior(
    field:
      | "priorTradeCreditorsPence"
      | "priorCtCreditorPence"
      | "priorVatCreditorPence"
      | "priorPayeCreditorPence"
      | "priorOtherCreditorsPence",
    val: number | null,
  ) {
    setComps((prev) => {
      const next = { ...prev, [field]: val };
      const sum =
        (next.priorTradeCreditorsPence ?? 0) +
        (next.priorCtCreditorPence ?? 0) +
        (next.priorVatCreditorPence ?? 0) +
        (next.priorPayeCreditorPence ?? 0) +
        (next.priorOtherCreditorsPence ?? 0);
      return { ...next, creditorsWithinOneYearPence: sum };
    });
  }

  function updateNote4Prior(
    field:
      | "priorBankLoansPence"
      | "priorDirectorsLoanPence"
      | "priorOtherLongTermCreditorsPence",
    val: number | null,
  ) {
    setComps((prev) => {
      const next = { ...prev, [field]: val };
      const sum =
        (next.priorBankLoansPence ?? 0) +
        (next.priorDirectorsLoanPence ?? 0) +
        (next.priorOtherLongTermCreditorsPence ?? 0);
      return { ...next, creditorsAfterOneYearPence: sum };
    });
  }

  // Live prior-year computed subtotals from editable `comps`
  const priorNote1Nbv = comps.priorNote1
    ? Object.values(comps.priorNote1).reduce(
        (s, c) => s + Math.max(0, (c.costCfPence ?? 0) - (c.depCfPence ?? 0)),
        0,
      )
    : null;
  const priorFixedAssetsTotal =
    comps.fixedAssetsPence ??
    (priorNote1Nbv != null && priorNote1Nbv > 0 ? priorNote1Nbv : null);
  const pyGp = priorGrossProfit(comps);
  const pyPbt = priorProfitBeforeTax(comps);
  const pyPat = priorProfitAfterTax(comps);
  const pyRetainedCf = comps.profitAndLossReservePence;
  const pyRetainedBf =
    pyRetainedCf != null && pyPat != null
      ? pyRetainedCf - pyPat + (comps.dividendsPence ?? 0)
      : null;
  const pyNetCurrent =
    comps.cashAtBankPence == null &&
    priorDebtorsTotal == null &&
    priorCredWithinTotal == null
      ? null
      : (priorDebtorsTotal ?? 0) +
        (comps.cashAtBankPence ?? 0) -
        (priorCredWithinTotal ?? 0);
  const pyTotalNetAssets =
    priorFixedAssetsTotal == null && pyNetCurrent == null
      ? null
      : (priorFixedAssetsTotal ?? 0) +
        (pyNetCurrent ?? 0) -
        (priorCredAfterTotal ?? 0);

  function savePrior() {
    if (!clientId) return;
    start(async () => {
      try {
        await saveAccountsComparatives({ clientId, ...comps });
        setEditingCard(null);
        router.refresh();
      } catch {
        /* silent on desk */
      }
    });
  }

  function priorYearHeader(
    card: "bs" | "pl" | "note2" | "note3" | "note4" | "note8",
  ) {
    const isEditing = editingCard === card;
    return (
      <th className="figures pb-2 text-right font-semibold">
        <span className="inline-flex items-center justify-end gap-1.5">
          <span>{py}</span>
          {canEditPrior ? (
            <button
              type="button"
              onClick={() => setEditingCard(isEditing ? null : card)}
              title={isEditing ? `Cancel editing ${py}` : `Edit ${py} figures`}
              aria-label={isEditing ? `Cancel editing ${py}` : `Edit ${py} figures`}
              className={`rounded px-1 py-0.5 text-xs transition-colors ${
                isEditing
                  ? "bg-sea text-white"
                  : "text-ink-soft hover:bg-sand hover:text-sea"
              }`}
            >
              ✎
            </button>
          ) : null}
        </span>
      </th>
    );
  }

  function renderRow(
    label: string,
    current: StatementAmount,
    opts?: {
      card?: "bs" | "pl";
      priorAmt?: StatementAmount;
      priorKey?: Exclude<keyof PriorYearComparatives, "priorNote1" | "priorNote8">;
      note?: string;
      negate?: boolean;
    },
  ) {
    const note = opts?.note;
    const negate = opts?.negate ?? false;
    const priorKey = opts?.priorKey;
    const priorAmt: StatementAmount =
      priorKey === "otherDebtorsPence" ||
      priorKey === "creditorsWithinOneYearPence" ||
      priorKey === "creditorsAfterOneYearPence"
        ? (opts?.priorAmt ?? comps[priorKey] ?? null)
        : priorKey != null
          ? (comps[priorKey] ?? opts?.priorAmt ?? null)
          : (opts?.priorAmt ?? null);
    const isEditingThisCard =
      canEditPrior && opts?.card != null && editingCard === opts.card;

    return (
      <tr className="border-b border-line/60">
        <td className="py-2 pr-4">{label}</td>
        {note ? (
          <td className="py-2 text-center text-xs text-ink-soft">{note}</td>
        ) : (
          <td className="py-2" />
        )}
        {cell(current, negate)}
        {showPriorYear ? (
          isEditingThisCard && priorKey ? (
            <td className="py-1.5 pl-2 text-right">
              <MoneyInput
                pence={
                  priorKey === "otherDebtorsPence"
                    ? priorDebtorsTotal
                    : priorKey === "creditorsWithinOneYearPence"
                      ? priorCredWithinTotal
                      : priorKey === "creditorsAfterOneYearPence"
                        ? priorCredAfterTotal
                        : comps[priorKey]
                }
                ariaLabel={`${label} (${py})`}
                allowNegative
                onChangePence={(next) =>
                  setComps((prev) => {
                    const updated = { ...prev, [priorKey]: next };
                    // Keep Note 2 / 3 / 4 breakdowns aligned when editing BS totals directly
                    if (priorKey === "otherDebtorsPence" && next != null) {
                      const fixed =
                        (prev.priorTradeDebtorsPence ?? 0) +
                        (prev.priorTaxDebtorsPence ?? 0);
                      updated.priorOtherDebtorsDetailPence = Math.max(
                        0,
                        Math.abs(next) - fixed,
                      );
                    } else if (
                      priorKey === "creditorsWithinOneYearPence" &&
                      next != null
                    ) {
                      const absNext = Math.abs(next);
                      updated.creditorsWithinOneYearPence = absNext;
                      const fixed =
                        (prev.priorTradeCreditorsPence ?? 0) +
                        (prev.priorCtCreditorPence ?? 0) +
                        (prev.priorVatCreditorPence ?? 0) +
                        (prev.priorPayeCreditorPence ?? 0);
                      updated.priorOtherCreditorsPence = Math.max(
                        0,
                        absNext - fixed,
                      );
                    } else if (
                      priorKey === "creditorsAfterOneYearPence" &&
                      next != null
                    ) {
                      const absNext = Math.abs(next);
                      updated.creditorsAfterOneYearPence = absNext;
                      const fixed =
                        (prev.priorBankLoansPence ?? 0) +
                        (prev.priorDirectorsLoanPence ?? 0);
                      updated.priorOtherLongTermCreditorsPence = Math.max(
                        0,
                        absNext - fixed,
                      );
                    }
                    return updated;
                  })
                }
              />
            </td>
          ) : (
            cell(priorAmt, negate)
          )
        ) : null}
      </tr>
    );
  }

  return (
    <div className="space-y-4">
      {/* Balance Sheet */}
      <details open className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-ink">
              Balance sheet
            </h3>
            <p className="mt-0.5 text-xs text-ink-soft">
              As at{" "}
              {new Date(`${draft.periodEnd}T12:00:00Z`).toLocaleDateString(
                "en-GB",
                { day: "numeric", month: "long", year: "numeric" },
              )}
            </p>
          </div>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="border-t border-line p-5">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="pb-2 font-semibold" />
                <th className="pb-2 text-center font-semibold">Notes</th>
                <th className="figures pb-2 text-right font-semibold">{y}</th>
                {showPriorYear ? priorYearHeader("bs") : null}
              </tr>
            </thead>
            <tbody>
              {renderRow("Fixed assets", curFixedAssets, {
                card: "bs",
                priorAmt: priorFixedAssetsTotal ?? prior?.balanceSheet.fixedAssetsPence ?? null,
                priorKey: "fixedAssetsPence",
                note: "1",
              })}
              <tr>
                <td
                  colSpan={cols}
                  className="pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft"
                >
                  Current assets
                </td>
              </tr>
              {renderRow("Other debtors", curDebtorsTotal, {
                card: "bs",
                priorAmt: priorDebtorsTotal,
                priorKey: "otherDebtorsPence",
                note: "2",
              })}
              {renderRow("Cash at bank", curCash, {
                card: "bs",
                priorAmt: comps.cashAtBankPence ?? prior?.balanceSheet.cashAtBankPence ?? null,
                priorKey: "cashAtBankPence",
              })}
              {renderRow(
                "Creditors — amounts due within one year",
                curCredWithinTotal,
                {
                  card: "bs",
                  priorAmt: priorCredWithinTotal,
                  priorKey: "creditorsWithinOneYearPence",
                  note: "3",
                  negate: true,
                },
              )}
              {renderRow(
                "Net current assets / (liabilities)",
                curNetCurrent,
                {
                  priorAmt: canEditPrior
                    ? pyNetCurrent
                    : (prior?.balanceSheet.netCurrentAssetsPence ?? null),
                },
              )}
              {renderRow(
                "Creditors — amounts due after more than one year",
                curCredAfterTotal,
                {
                  card: "bs",
                  priorAmt: priorCredAfterTotal,
                  priorKey: "creditorsAfterOneYearPence",
                  note: "4",
                  negate: true,
                },
              )}
              {renderRow(
                "Total net assets",
                curTotalNetAssets,
                {
                  priorAmt: canEditPrior
                    ? pyTotalNetAssets
                    : (prior?.balanceSheet.totalNetAssetsPence ?? null),
                },
              )}
              <tr>
                <td
                  colSpan={cols}
                  className="pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft"
                >
                  Represented by
                </td>
              </tr>
              {renderRow("Share capital", curShareCapital, {
                card: "bs",
                priorAmt: prior?.balanceSheet.shareCapitalPence ?? null,
                priorKey: "shareCapitalPence",
                note: "5",
              })}
              {renderRow(
                "Profit and loss reserve",
                curRetainedCf,
                {
                  card: "bs",
                  priorAmt:
                    prior?.balanceSheet.profitAndLossReservePence ?? null,
                  priorKey: "profitAndLossReservePence",
                  note: "6",
                },
              )}
              <tr className="border-t-2 border-ink/40 font-semibold">
                <td className="py-2 pr-4">Total capital and reserves</td>
                <td className="py-2" />
                <td className="figures py-2 text-right tabular-nums underline decoration-double">
                  {curTotalEquity != null ? gbp(curTotalEquity) : "–"}
                </td>
                {showPriorYear ? (
                  <td className="figures py-2 text-right tabular-nums underline decoration-double">
                    {pyTotalEquity != null ? gbp(pyTotalEquity) : "–"}
                  </td>
                ) : null}
              </tr>
            </tbody>
          </table>

          {(() => {
            const pyDiffPence =
              showPriorYear && pyTotalNetAssets != null && pyTotalEquity != null
                ? pyTotalNetAssets - pyTotalEquity
                : null;
            const pyUnbalanced =
              pyDiffPence !== null && Math.abs(pyDiffPence) > 100;
            const curUnbalanced =
              bsDiffPence !== null && Math.abs(bsDiffPence) > 100;
            const unmatchedAssetAdditions =
              computedTotal.additions + computedIntangibleTotal.additions;

            if (bsDiffPence === null && !pyUnbalanced) return null;

            const parts: string[] = [];
            if (pyUnbalanced && pyDiffPence !== null) {
              parts.push(
                `${py} opening balance sheet is out by ${gbp(Math.abs(pyDiffPence))} (re-upload ${py} accounts or click ✎ on ${py})`,
              );
            }
            if (unmatchedAssetAdditions > 0 && curUnbalanced) {
              parts.push(
                `Note 1/1b has ${gbp(unmatchedAssetAdditions)} of asset additions — ensure matching bank/creditor/loan entries`,
              );
            }

            return (
              <div
                className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
                  !curUnbalanced && !pyUnbalanced
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                {!curUnbalanced && !pyUnbalanced ? (
                  <span className="font-semibold">
                    ✓ Balance sheet balanced · Total net assets (
                    {gbp(curTotalNetAssets ?? 0)}) = Capital &amp; reserves (
                    {gbp(curTotalEquity ?? 0)})
                  </span>
                ) : (
                  <span>
                    {curUnbalanced && bsDiffPence !== null ? (
                      <strong>
                        {y} balance sheet difference:{" "}
                        {gbp(Math.abs(bsDiffPence))}
                      </strong>
                    ) : (
                      <strong>{py} comparative balance sheet unbalanced</strong>
                    )}
                    {parts.length > 0
                      ? ` — ${parts.join("; ")}.`
                      : " — check opening cash/reserves, unallocated bank heads, or manual adjustments."}
                  </span>
                )}
              </div>
            );
          })()}

          {canEditPrior && editingCard === "bs" ? (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-xs"
                disabled={pending}
                onClick={savePrior}
              >
                {pending ? "Saving…" : `Save ${py} figures`}
              </button>
            </div>
          ) : null}
        </div>
      </details>

      {/* Profit and Loss Account */}
      <details open className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-ink">
              Profit and loss account
            </h3>
            <p className="mt-0.5 text-xs text-ink-soft">
              For the period{" "}
              {new Date(`${draft.periodStart}T12:00:00Z`).toLocaleDateString(
                "en-GB",
                { day: "numeric", month: "long", year: "numeric" },
              )}{" "}
              to{" "}
              {new Date(`${draft.periodEnd}T12:00:00Z`).toLocaleDateString(
                "en-GB",
                { day: "numeric", month: "long", year: "numeric" },
              )}
            </p>
          </div>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="border-t border-line p-5">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="pb-2 font-semibold" />
                <th className="pb-2 text-center font-semibold">Notes</th>
                <th className="figures pb-2 text-right font-semibold">{y}</th>
                {showPriorYear ? priorYearHeader("pl") : null}
              </tr>
            </thead>
            <tbody>
              {renderRow("Turnover", draft.turnoverPence, {
                card: "pl",
                priorAmt: prior?.turnoverPence ?? null,
                priorKey: "turnoverPence",
                note: "7",
              })}
              {renderRow("Cost of sales", draft.costOfSalesPence, {
                card: "pl",
                priorAmt: prior?.costOfSalesPence ?? null,
                priorKey: "costOfSalesPence",
                negate: true,
              })}
              {renderRow("Gross profit", draft.grossProfitPence, {
                priorAmt: canEditPrior ? pyGp : (prior?.grossProfitPence ?? null),
              })}
              {renderRow("Administrative expenses", curAdminExpenses, {
                card: "pl",
                priorAmt: prior?.adminExpensesPence ?? null,
                priorKey: "adminExpensesPence",
                note: "8",
                negate: true,
              })}
              {renderRow(
                "Profit / (loss) before taxation",
                curProfitBeforeTax,
                {
                  priorAmt: canEditPrior
                    ? pyPbt
                    : (prior?.profitBeforeTaxPence ?? null),
                },
              )}
              {renderRow("Taxation", curTaxation, {
                card: "pl",
                priorAmt: prior?.taxationPence ?? null,
                priorKey: "taxationPence",
                note: "9",
                negate: true,
              })}
              {renderRow(
                "Profit / (loss) after taxation",
                curProfitAfterTax,
                {
                  priorAmt: canEditPrior
                    ? pyPat
                    : (prior?.profitAfterTaxPence ?? null),
                },
              )}
              {renderRow("Dividends", draft.dividendsPence, {
                card: "pl",
                priorAmt: prior?.dividendsPence ?? null,
                priorKey: "dividendsPence",
                note: "10",
                negate: true,
              })}
              {renderRow(
                "Profit / (loss) brought forward",
                curRetainedBf,
                {
                  priorAmt: canEditPrior
                    ? pyRetainedBf
                    : (prior?.retainedBroughtForwardPence ?? null),
                },
              )}
              {renderRow(
                "Retained profit / (loss) carried forward",
                curRetainedCf,
                {
                  priorAmt: canEditPrior
                    ? pyRetainedCf
                    : (prior?.retainedCarriedForwardPence ?? null),
                },
              )}
            </tbody>
          </table>

          {canEditPrior && editingCard === "pl" ? (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-xs"
                disabled={pending}
                onClick={savePrior}
              >
                {pending ? "Saving…" : `Save ${py} figures`}
              </button>
            </div>
          ) : null}
        </div>
      </details>

      {/* Note 1 — Tangible Fixed Assets */}
      <details className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
              Note 1 — Tangible fixed assets
            </h3>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setNote1Edit((v) => !v);
              }}
              title={note1Edit ? "Finish editing tangible assets" : "Edit tangible assets"}
              className={`rounded px-1.5 py-0.5 text-xs font-semibold transition-colors ${
                note1Edit
                  ? "bg-sea text-white"
                  : "text-ink-soft hover:bg-sand hover:text-sea"
              }`}
            >
              ✎ {note1Edit ? "Done" : "Edit"}
            </button>
          </div>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="space-y-4 overflow-x-auto border-t border-line p-5">
          {depRulesOpen ? (
            <div className="rounded-xl border border-sea/30 bg-sea/5 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-sea">
                  Depreciation policy rules (by asset class)
                </p>
                <button
                  type="button"
                  onClick={() => setDepRulesOpen(false)}
                  className="btn btn-secondary px-2.5 py-1 text-xs"
                >
                  Done
                </button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ASSET_CLASSES.map(({ key, label }) => {
                  const cfg = assetsState[key];
                  return (
                    <div
                      key={key}
                      className="rounded-lg border border-line bg-white p-3 space-y-2"
                    >
                      <p className="text-xs font-bold text-ink">{label}</p>
                      <label className="block text-[11px] text-ink-soft">
                        Method
                        <select
                          className="input mt-1 w-full py-1 text-xs"
                          value={cfg.method}
                          onChange={(e) =>
                            updateAssetClass(key, {
                              method: e.target.value as DepMethod,
                              ratePercent:
                                e.target.value === "none"
                                  ? 0
                                  : cfg.ratePercent || 20,
                            })
                          }
                        >
                          {(Object.keys(DEP_METHOD_LABELS) as DepMethod[]).map(
                            (m) => (
                              <option key={m} value={m}>
                                {DEP_METHOD_LABELS[m]}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="block text-[11px] text-ink-soft">
                        Annual rate (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          disabled={cfg.method === "none"}
                          className="input figures mt-1 w-full py-1 text-right text-xs"
                          value={cfg.ratePercent}
                          onChange={(e) =>
                            updateAssetClass(key, {
                              ratePercent: Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0),
                              ),
                            })
                          }
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <table className="w-full min-w-[44rem] table-fixed text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="w-[28%] pb-2 pr-3 font-semibold" />
                {ASSET_CLASSES.map(({ key, label }) => (
                  <th
                    key={key}
                    className="figures w-[14.5%] px-2 pb-2 text-right font-semibold"
                  >
                    <div>{label}</div>
                    <div className="text-[10px] font-normal normal-case text-ink-soft">
                      {assetsState[key].method === "none"
                        ? "0%"
                        : assetsState[key].method === "double_declining"
                          ? `${assetsState[key].ratePercent}% × 2 = ${Math.min(100, assetsState[key].ratePercent * 2)}% Double declining`
                          : `${assetsState[key].ratePercent}% ${DEP_METHOD_LABELS[assetsState[key].method]}`}
                    </div>
                  </th>
                ))}
                <th className="figures w-[14%] border-l border-line pl-3 pb-2 text-right font-semibold">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Cost brought forward</td>
                {ASSET_CLASSES.map(({ key, label }) => (
                  <td key={key} className="figures px-2 py-1.5 text-right">
                    {note1Edit ? (
                      <MoneyInput
                        pence={assetsState[key].costBfPence}
                        ariaLabel={`${label} cost brought forward`}
                        onChangePence={(next) =>
                          updateAssetClass(key, { costBfPence: next ?? 0 })
                        }
                      />
                    ) : (
                      gbp(computedAssets[key].costBf)
                    )}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedTotal.costBf)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Additions</td>
                {ASSET_CLASSES.map(({ key, label }) => (
                  <td key={key} className="figures px-2 py-1.5 text-right">
                    {note1Edit ? (
                      <MoneyInput
                        pence={assetsState[key].additionsPence}
                        ariaLabel={`${label} additions`}
                        onChangePence={(next) =>
                          updateAssetClass(key, { additionsPence: next ?? 0 })
                        }
                      />
                    ) : (
                      gbp(computedAssets[key].additions)
                    )}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedTotal.additions)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3 font-medium">Cost carried forward</td>
                {ASSET_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedAssets[key].costCf)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedTotal.costCf)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Depreciation brought forward</td>
                {ASSET_CLASSES.map(({ key, label }) => (
                  <td key={key} className="figures px-2 py-1.5 text-right">
                    {note1Edit ? (
                      <MoneyInput
                        pence={assetsState[key].depBfPence}
                        ariaLabel={`${label} depreciation brought forward`}
                        onChangePence={(next) =>
                          updateAssetClass(key, { depBfPence: next ?? 0 })
                        }
                      />
                    ) : (
                      gbp(computedAssets[key].depBf)
                    )}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedTotal.depBf)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Depreciation for the year</span>
                    <button
                      type="button"
                      onClick={() => setDepRulesOpen((v) => !v)}
                      title="Edit depreciation policy rules"
                      aria-label="Edit depreciation policy rules"
                      className={`rounded px-1 py-0.5 text-xs transition-colors ${
                        depRulesOpen
                          ? "bg-sea text-white"
                          : "text-ink-soft hover:bg-sand hover:text-sea"
                      }`}
                    >
                      ✎
                    </button>
                  </span>
                </td>
                {ASSET_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedAssets[key].depCharge)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedTotal.depCharge)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Depreciation carried forward</td>
                {ASSET_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedAssets[key].depCf)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedTotal.depCf)}
                </td>
              </tr>
              <tr className="font-semibold">
                <td className="py-2 pr-3">Net book value carried forward</td>
                {ASSET_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedAssets[key].nbvCf)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right">
                  {gbp(computedTotal.nbvCf)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      {/* Note 1b — Intangible Fixed Assets & Amortisation */}
      <details className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
              Note 1b — Intangible fixed assets
            </h3>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setNote1bEdit((v) => !v);
              }}
              title={
                note1bEdit
                  ? "Finish editing intangible assets"
                  : "Edit intangible assets"
              }
              className={`rounded px-1.5 py-0.5 text-xs font-semibold transition-colors ${
                note1bEdit
                  ? "bg-sea text-white"
                  : "text-ink-soft hover:bg-sand hover:text-sea"
              }`}
            >
              ✎ {note1bEdit ? "Done" : "Edit"}
            </button>
          </div>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="space-y-4 overflow-x-auto border-t border-line p-5">
          {amortRulesOpen ? (
            <div className="rounded-xl border border-sea/30 bg-sea/5 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-sea">
                  Amortisation policy rules (FRS 102 · by asset class)
                </p>
                <button
                  type="button"
                  onClick={() => setAmortRulesOpen(false)}
                  className="btn btn-secondary px-2.5 py-1 text-xs"
                >
                  Done
                </button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {INTANGIBLE_CLASSES.map(({ key, label }) => {
                  const cfg = intangiblesState[key];
                  return (
                    <div
                      key={key}
                      className="space-y-2 rounded-lg border border-line bg-white p-3"
                    >
                      <p className="text-xs font-bold text-ink">{label}</p>
                      <label className="block text-[11px] text-ink-soft">
                        Method
                        <select
                          className="input mt-1 w-full py-1 text-xs"
                          value={cfg.method}
                          onChange={(e) =>
                            updateIntangibleClass(key, {
                              method: e.target.value as DepMethod,
                              ratePercent:
                                e.target.value === "none"
                                  ? 0
                                  : cfg.ratePercent || 20,
                            })
                          }
                        >
                          {(Object.keys(DEP_METHOD_LABELS) as DepMethod[]).map(
                            (m) => (
                              <option key={m} value={m}>
                                {DEP_METHOD_LABELS[m]}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="block text-[11px] text-ink-soft">
                        Annual rate (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          disabled={cfg.method === "none"}
                          className="input figures mt-1 w-full py-1 text-right text-xs"
                          value={cfg.ratePercent}
                          onChange={(e) =>
                            updateIntangibleClass(key, {
                              ratePercent: Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0),
                              ),
                            })
                          }
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <table className="w-full min-w-[44rem] table-fixed text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="w-[28%] pb-2 pr-3 font-semibold" />
                {INTANGIBLE_CLASSES.map(({ key, label }) => (
                  <th
                    key={key}
                    className="figures w-[14.5%] px-2 pb-2 text-right font-semibold"
                  >
                    <div>{label}</div>
                    <div className="text-[10px] font-normal normal-case text-ink-soft">
                      {intangiblesState[key].method === "none"
                        ? "0%"
                        : intangiblesState[key].method === "double_declining"
                          ? `${intangiblesState[key].ratePercent}% × 2 = ${Math.min(100, intangiblesState[key].ratePercent * 2)}% Double declining`
                          : `${intangiblesState[key].ratePercent}% ${DEP_METHOD_LABELS[intangiblesState[key].method]}`}
                    </div>
                  </th>
                ))}
                <th className="figures w-[14%] border-l border-line pl-3 pb-2 text-right font-semibold">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Cost brought forward</td>
                {INTANGIBLE_CLASSES.map(({ key, label }) => (
                  <td key={key} className="figures px-2 py-1.5 text-right">
                    {note1bEdit ? (
                      <MoneyInput
                        pence={intangiblesState[key].costBfPence}
                        ariaLabel={`${label} cost brought forward`}
                        onChangePence={(next) =>
                          updateIntangibleClass(key, { costBfPence: next ?? 0 })
                        }
                      />
                    ) : (
                      gbp(computedIntangibles[key].costBf)
                    )}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedIntangibleTotal.costBf)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Additions</td>
                {INTANGIBLE_CLASSES.map(({ key, label }) => (
                  <td key={key} className="figures px-2 py-1.5 text-right">
                    {note1bEdit ? (
                      <MoneyInput
                        pence={intangiblesState[key].additionsPence}
                        ariaLabel={`${label} additions`}
                        onChangePence={(next) =>
                          updateIntangibleClass(key, {
                            additionsPence: next ?? 0,
                          })
                        }
                      />
                    ) : (
                      gbp(computedIntangibles[key].additions)
                    )}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedIntangibleTotal.additions)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3 font-medium">Cost carried forward</td>
                {INTANGIBLE_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedIntangibles[key].costCf)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedIntangibleTotal.costCf)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Amortisation brought forward</td>
                {INTANGIBLE_CLASSES.map(({ key, label }) => (
                  <td key={key} className="figures px-2 py-1.5 text-right">
                    {note1bEdit ? (
                      <MoneyInput
                        pence={intangiblesState[key].depBfPence}
                        ariaLabel={`${label} amortisation brought forward`}
                        onChangePence={(next) =>
                          updateIntangibleClass(key, { depBfPence: next ?? 0 })
                        }
                      />
                    ) : (
                      gbp(computedIntangibles[key].depBf)
                    )}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedIntangibleTotal.depBf)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Amortisation for the year</span>
                    <button
                      type="button"
                      onClick={() => setAmortRulesOpen((v) => !v)}
                      title="Edit amortisation policy rules"
                      aria-label="Edit amortisation policy rules"
                      className={`rounded px-1 py-0.5 text-xs transition-colors ${
                        amortRulesOpen
                          ? "bg-sea text-white"
                          : "text-ink-soft hover:bg-sand hover:text-sea"
                      }`}
                    >
                      ✎
                    </button>
                  </span>
                </td>
                {INTANGIBLE_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedIntangibles[key].depCharge)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedIntangibleTotal.depCharge)}
                </td>
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-3">Amortisation carried forward</td>
                {INTANGIBLE_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedIntangibles[key].depCf)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right font-medium">
                  {gbp(computedIntangibleTotal.depCf)}
                </td>
              </tr>
              <tr className="font-semibold">
                <td className="py-2 pr-3">Net book value carried forward</td>
                {INTANGIBLE_CLASSES.map(({ key }) => (
                  <td key={key} className="figures px-2 py-2 text-right">
                    {gbp(computedIntangibles[key].nbvCf)}
                  </td>
                ))}
                <td className="figures border-l border-line pl-3 py-2 text-right">
                  {gbp(computedIntangibleTotal.nbvCf)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      {/* Note 2 — Other Debtors */}
      <details className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
            Note 2 — Other debtors
          </h3>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="border-t border-line p-5">
          <table className="w-full table-fixed text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="w-[56%] pb-2 font-semibold" />
                <th className="figures w-[22%] pb-2 text-right font-semibold">{y}</th>
                {showPriorYear ? priorYearHeader("note2") : null}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>Trade debtors</div>
                  {(priorTradeDeb > 0 || settlements.tradeDebtorsReceivedPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorTradeDeb > 0 ? `b/f ${gbp(priorTradeDeb)}` : null}
                      {baseTradeDeb > 0 ? ` + ${gbp(baseTradeDeb)}` : null}
                      {settlements.tradeDebtorsReceivedPence > 0
                        ? ` − received ${gbp(settlements.tradeDebtorsReceivedPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curTradeDeb)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note2" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorTradeDebtorsPence}
                        ariaLabel={`Trade debtors (${py})`}
                        onChangePence={(next) =>
                          updateNote2Prior("priorTradeDebtorsPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorTradeDebtorsPence != null
                        ? gbp(comps.priorTradeDebtorsPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>VAT / PAYE / Tax debtors</div>
                  {(priorTaxDeb > 0 || settlements.vatRefundPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorTaxDeb > 0 ? `b/f ${gbp(priorTaxDeb)}` : null}
                      {baseTaxDeb > 0 ? ` + ${gbp(baseTaxDeb)}` : null}
                      {settlements.vatRefundPence > 0
                        ? ` − refunded ${gbp(settlements.vatRefundPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curTaxDeb)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note2" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorTaxDebtorsPence}
                        ariaLabel={`VAT / PAYE / Tax debtors (${py})`}
                        onChangePence={(next) =>
                          updateNote2Prior("priorTaxDebtorsPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorTaxDebtorsPence != null
                        ? gbp(comps.priorTaxDebtorsPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>Other debtors</div>
                  {(priorOtherDeb > 0 || settlements.otherDebtorsReceivedPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorOtherDeb > 0 ? `b/f ${gbp(priorOtherDeb)}` : null}
                      {baseOtherDeb > 0 ? ` + ${gbp(baseOtherDeb)}` : null}
                      {settlements.otherDebtorsReceivedPence > 0
                        ? ` − received ${gbp(settlements.otherDebtorsReceivedPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curOtherDeb)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note2" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorOtherDebtorsDetailPence}
                        ariaLabel={`Other debtors (${py})`}
                        onChangePence={(next) =>
                          updateNote2Prior("priorOtherDebtorsDetailPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorOtherDebtorsDetailPence != null
                        ? gbp(comps.priorOtherDebtorsDetailPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              {customDebtors.map((row) => (
                <tr key={row.id} className="border-b border-line/60">
                  <td className="py-2 pr-4">
                    <span className="inline-flex items-center gap-2">
                      <span>{row.label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          saveCustomDebtors(
                            customDebtors.filter((r) => r.id !== row.id),
                          )
                        }
                        title={`Remove ${row.label}`}
                        className="text-xs text-ink-soft hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  </td>
                  <td className="figures py-1.5 pl-2 text-right">
                    <MoneyInput
                      pence={row.currentPence + row.priorPence}
                      ariaLabel={`${row.label} (${y})`}
                      onChangePence={(next) =>
                        saveCustomDebtors(
                          customDebtors.map((r) =>
                            r.id === row.id
                              ? {
                                  ...r,
                                  currentPence: Math.max(
                                    0,
                                    (next ?? 0) - r.priorPence,
                                  ),
                                }
                              : r,
                          ),
                        )
                      }
                    />
                  </td>
                  {showPriorYear ? (
                    <td className="figures py-1.5 pl-2 text-right">
                      {canEditPrior && editingCard === "note2" ? (
                        <MoneyInput
                          pence={row.priorPence}
                          ariaLabel={`${row.label} (${py})`}
                          onChangePence={(next) =>
                            saveCustomDebtors(
                              customDebtors.map((r) =>
                                r.id === row.id
                                  ? { ...r, priorPence: next ?? 0 }
                                  : r,
                              ),
                            )
                          }
                        />
                      ) : (
                        <span className="text-ink-soft">
                          {row.priorPence > 0 ? gbp(row.priorPence) : "—"}
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-2 pr-4">Total debtors</td>
                <td className="figures py-2 text-right">{gbp(curDebtorsTotal)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note2" && !hasNote2Breakdown && customDebtors.length === 0 ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.otherDebtorsPence}
                        ariaLabel={`Total debtors (${py})`}
                        onChangePence={(next) =>
                          setComps((prev) => ({
                            ...prev,
                            otherDebtorsPence: next,
                          }))
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right">
                      {priorDebtorsTotal != null || customDebtorsPriorTotal > 0
                        ? gbp((priorDebtorsTotal ?? 0) + customDebtorsPriorTotal)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {addingDebtor ? (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const label = newDebtorLabel.trim();
                  if (!label) return;
                  saveCustomDebtors([
                    ...customDebtors,
                    {
                      id: `deb-${Date.now()}`,
                      label,
                      currentPence: 0,
                      priorPence: 0,
                    },
                  ]);
                  setNewDebtorLabel("");
                  setAddingDebtor(false);
                }}
              >
                <input
                  type="text"
                  className="input py-1 text-xs"
                  placeholder="Category name (e.g. Prepayments)"
                  value={newDebtorLabel}
                  onChange={(e) => setNewDebtorLabel(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn btn-primary px-2.5 py-1 text-xs">
                  Add
                </button>
                <button
                  type="button"
                  className="btn btn-secondary px-2.5 py-1 text-xs"
                  onClick={() => {
                    setAddingDebtor(false);
                    setNewDebtorLabel("");
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="btn btn-secondary px-2.5 py-1 text-xs"
                onClick={() => setAddingDebtor(true)}
              >
                + Add debtor category
              </button>
            )}
          </div>
          {canEditPrior && editingCard === "note2" ? (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-xs"
                disabled={pending}
                onClick={savePrior}
              >
                {pending ? "Saving…" : `Save ${py} figures`}
              </button>
            </div>
          ) : null}
        </div>
      </details>

      {/* Note 3 — Creditors due within one year */}
      <details className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
            Note 3 — Creditors: amounts falling due within one year
          </h3>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="border-t border-line p-5">
          <table className="w-full table-fixed text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="w-[56%] pb-2 font-semibold" />
                <th className="figures w-[22%] pb-2 text-right font-semibold">{y}</th>
                {showPriorYear ? priorYearHeader("note3") : null}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>Trade creditors</div>
                  {(priorTradeCred > 0 || settlements.tradeCreditorsPaidPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorTradeCred > 0 ? `b/f ${gbp(priorTradeCred)}` : null}
                      {baseTradeCred > 0 ? ` + ${gbp(baseTradeCred)}` : null}
                      {settlements.tradeCreditorsPaidPence > 0
                        ? ` − paid ${gbp(settlements.tradeCreditorsPaidPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curTradeCred)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note3" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorTradeCreditorsPence}
                        ariaLabel={`Trade creditors (${py})`}
                        onChangePence={(next) =>
                          updateNote3Prior("priorTradeCreditorsPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorTradeCreditorsPence != null
                        ? gbp(comps.priorTradeCreditorsPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>Corporation tax</div>
                  {(priorCtCred > 0 || settlements.ctPaidPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorCtCred > 0 ? `b/f ${gbp(priorCtCred)}` : null}
                      {baseCtCred > 0 ? ` + ${gbp(baseCtCred)}` : null}
                      {settlements.ctPaidPence > 0
                        ? ` − paid ${gbp(settlements.ctPaidPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curCtCred)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note3" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorCtCreditorPence}
                        ariaLabel={`Corporation tax (${py})`}
                        onChangePence={(next) =>
                          updateNote3Prior("priorCtCreditorPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorCtCreditorPence != null
                        ? gbp(comps.priorCtCreditorPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>VAT</div>
                  {(priorVatCred > 0 || settlements.vatPaidPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorVatCred > 0 ? `b/f ${gbp(priorVatCred)}` : null}
                      {baseVatCred > 0 ? ` + ${gbp(baseVatCred)}` : null}
                      {settlements.vatPaidPence > 0
                        ? ` − paid ${gbp(settlements.vatPaidPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curVatCred)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note3" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorVatCreditorPence}
                        ariaLabel={`VAT (${py})`}
                        onChangePence={(next) =>
                          updateNote3Prior("priorVatCreditorPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorVatCreditorPence != null
                        ? gbp(comps.priorVatCreditorPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>PAYE &amp; NIC</div>
                  {(priorPayeCred > 0 || settlements.payePaidPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorPayeCred > 0 ? `b/f ${gbp(priorPayeCred)}` : null}
                      {basePayeCred > 0 ? ` + ${gbp(basePayeCred)}` : null}
                      {settlements.payePaidPence > 0
                        ? ` − paid ${gbp(settlements.payePaidPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curPayeCred)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note3" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorPayeCreditorPence}
                        ariaLabel={`PAYE & NIC (${py})`}
                        onChangePence={(next) =>
                          updateNote3Prior("priorPayeCreditorPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorPayeCreditorPence != null
                        ? gbp(comps.priorPayeCreditorPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>Accountancy, accruals &amp; other creditors</div>
                  {(priorOtherCred > 0 || settlements.otherCreditorsPaidPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorOtherCred > 0 ? `b/f ${gbp(priorOtherCred)}` : null}
                      {baseOtherCred > 0 ? ` + ${gbp(baseOtherCred)}` : null}
                      {settlements.otherCreditorsPaidPence > 0
                        ? ` − paid ${gbp(settlements.otherCreditorsPaidPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curOtherCredWithExcess)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note3" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorOtherCreditorsPence}
                        ariaLabel={`Accountancy, accruals & other creditors (${py})`}
                        onChangePence={(next) =>
                          updateNote3Prior("priorOtherCreditorsPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorOtherCreditorsPence != null
                        ? gbp(comps.priorOtherCreditorsPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              {customCreditors.map((row) => (
                <tr key={row.id} className="border-b border-line/60">
                  <td className="py-2 pr-4">
                    <span className="inline-flex items-center gap-2">
                      <span>{row.label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          saveCustomCreditors(
                            customCreditors.filter((r) => r.id !== row.id),
                          )
                        }
                        title={`Remove ${row.label}`}
                        className="text-xs text-ink-soft hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  </td>
                  <td className="figures py-1.5 pl-2 text-right">
                    <MoneyInput
                      pence={row.currentPence + row.priorPence}
                      ariaLabel={`${row.label} (${y})`}
                      onChangePence={(next) =>
                        saveCustomCreditors(
                          customCreditors.map((r) =>
                            r.id === row.id
                              ? {
                                  ...r,
                                  currentPence: Math.max(
                                    0,
                                    (next ?? 0) - r.priorPence,
                                  ),
                                }
                              : r,
                          ),
                        )
                      }
                    />
                  </td>
                  {showPriorYear ? (
                    <td className="figures py-1.5 pl-2 text-right">
                      {canEditPrior && editingCard === "note3" ? (
                        <MoneyInput
                          pence={row.priorPence}
                          ariaLabel={`${row.label} (${py})`}
                          onChangePence={(next) =>
                            saveCustomCreditors(
                              customCreditors.map((r) =>
                                r.id === row.id
                                  ? { ...r, priorPence: next ?? 0 }
                                  : r,
                              ),
                            )
                          }
                        />
                      ) : (
                        <span className="text-ink-soft">
                          {row.priorPence > 0 ? gbp(row.priorPence) : "—"}
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
              {allocatedCreditors.map((item, idx) => (
                <tr key={`alloc-${idx}`} className="border-b border-line/60 bg-sea/5">
                  <td className="py-2 pr-4">
                    <div>{item.label}</div>
                    <div className="text-[11px] text-ink-soft">
                      Allocated from Bank heads
                    </div>
                  </td>
                  <td className="figures py-2 text-right">{gbp(item.amountPence)}</td>
                  {showPriorYear ? (
                    <td className="figures py-2 text-right text-ink-soft">—</td>
                  ) : null}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-2 pr-4">Total creditors due within one year</td>
                <td className="figures py-2 text-right">{gbp(curCredWithinTotal)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note3" && !hasNote3Breakdown && customCreditors.length === 0 ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.creditorsWithinOneYearPence}
                        ariaLabel={`Total creditors due within one year (${py})`}
                        onChangePence={(next) =>
                          setComps((prev) => ({
                            ...prev,
                            creditorsWithinOneYearPence: next,
                          }))
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right">
                      {priorCredWithinTotal != null || customCreditorsPriorTotal > 0
                        ? gbp((priorCredWithinTotal ?? 0) + customCreditorsPriorTotal)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {addingCreditor ? (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const label = newCreditorLabel.trim();
                  if (!label) return;
                  saveCustomCreditors([
                    ...customCreditors,
                    {
                      id: `cred-${Date.now()}`,
                      label,
                      currentPence: 0,
                      priorPence: 0,
                    },
                  ]);
                  setNewCreditorLabel("");
                  setAddingCreditor(false);
                }}
              >
                <input
                  type="text"
                  className="input py-1 text-xs"
                  placeholder="Category name (e.g. Pension creditor)"
                  value={newCreditorLabel}
                  onChange={(e) => setNewCreditorLabel(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn btn-primary px-2.5 py-1 text-xs">
                  Add
                </button>
                <button
                  type="button"
                  className="btn btn-secondary px-2.5 py-1 text-xs"
                  onClick={() => {
                    setAddingCreditor(false);
                    setNewCreditorLabel("");
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="btn btn-secondary px-2.5 py-1 text-xs"
                onClick={() => setAddingCreditor(true)}
              >
                + Add creditor category
              </button>
            )}
          </div>
          {canEditPrior && editingCard === "note3" ? (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-xs"
                disabled={pending}
                onClick={savePrior}
              >
                {pending ? "Saving…" : `Save ${py} figures`}
              </button>
            </div>
          ) : null}
        </div>
      </details>

      {/* Note 4 — Creditors due after more than one year */}
      <details className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
            Note 4 — Creditors: amounts falling due after more than one year
          </h3>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="border-t border-line p-5">
          <table className="w-full table-fixed text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="w-[56%] pb-2 font-semibold" />
                <th className="figures w-[22%] pb-2 text-right font-semibold">{y}</th>
                {showPriorYear ? priorYearHeader("note4") : null}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">
                  <div>Bank loans &amp; HP</div>
                  {(priorBankLoans > 0 ||
                    settlements.loanRepaidPence > 0 ||
                    settlements.loanAdvancedPence > 0) && (
                    <div className="text-[11px] text-ink-soft">
                      {priorBankLoans > 0 ? `b/f ${gbp(priorBankLoans)}` : null}
                      {settlements.loanAdvancedPence > 0
                        ? ` + advanced ${gbp(settlements.loanAdvancedPence)}`
                        : null}
                      {settlements.loanRepaidPence > 0
                        ? ` − repaid ${gbp(settlements.loanRepaidPence)}`
                        : null}
                    </div>
                  )}
                </td>
                <td className="figures py-2 text-right">{gbp(curBankLoans)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note4" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorBankLoansPence}
                        ariaLabel={`Bank loans & HP (${py})`}
                        onChangePence={(next) =>
                          updateNote4Prior("priorBankLoansPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorBankLoansPence != null
                        ? gbp(comps.priorBankLoansPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">Director’s loan</td>
                <td className="figures py-2 text-right">{gbp(curDirectorsLoan)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note4" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorDirectorsLoanPence}
                        ariaLabel={`Director's loan (${py})`}
                        onChangePence={(next) =>
                          updateNote4Prior("priorDirectorsLoanPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorDirectorsLoanPence != null
                        ? gbp(comps.priorDirectorsLoanPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="border-b border-line/60">
                <td className="py-2 pr-4">Other long-term creditors</td>
                <td className="figures py-2 text-right">{gbp(curOtherLt)}</td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note4" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.priorOtherLongTermCreditorsPence}
                        ariaLabel={`Other long-term creditors (${py})`}
                        onChangePence={(next) =>
                          updateNote4Prior("priorOtherLongTermCreditorsPence", next)
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.priorOtherLongTermCreditorsPence != null
                        ? gbp(comps.priorOtherLongTermCreditorsPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
              <tr className="font-semibold">
                <td className="py-2 pr-4">Total creditors due after more than one year</td>
                <td className="figures py-2 text-right">
                  {curCredAfterTotal != null ? gbp(curCredAfterTotal) : "—"}
                </td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note4" && !hasNote4Breakdown ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.creditorsAfterOneYearPence}
                        ariaLabel={`Creditors due after one year (${py})`}
                        onChangePence={(next) =>
                          setComps((prev) => ({
                            ...prev,
                            creditorsAfterOneYearPence: next,
                          }))
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right">
                      {priorCredAfterTotal != null
                        ? gbp(priorCredAfterTotal)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
            </tbody>
          </table>
          {canEditPrior && editingCard === "note4" ? (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-xs"
                disabled={pending}
                onClick={savePrior}
              >
                {pending ? "Saving…" : `Save ${py} figures`}
              </button>
            </div>
          ) : null}
        </div>
      </details>

      {/* Note 8 — Administrative expenses */}
      <details className="group overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none [&::-webkit-details-marker]:hidden">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
            Note 8 — Administrative expenses
          </h3>
          <span className="shrink-0 text-ink-soft transition group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="border-t border-line p-5">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-ink-soft">
                <th className="pb-2 font-semibold" />
                <th className="figures pb-2 text-right font-semibold">{y}</th>
                {showPriorYear ? priorYearHeader("note8") : null}
              </tr>
            </thead>
            <tbody>
              {NOTE8_KEYS.map((k) => {
                const amount = k === "depreciation" ? curDepNote8 : draft.note8[k];
                const priorVal = comps.priorNote8?.[k] ?? null;
                if (!amount && !priorVal && editingCard !== "note8") return null;
                return (
                  <tr key={k} className="border-b border-line/60">
                    <td className="py-2 pr-4">{draft.note8Labels[k]}</td>
                    <td className="figures py-2 text-right tabular-nums">
                      {amount ? gbp(amount) : "—"}
                    </td>
                    {showPriorYear ? (
                      canEditPrior && editingCard === "note8" ? (
                        <td className="py-1.5 pl-2 text-right">
                          <MoneyInput
                            pence={priorVal}
                            ariaLabel={`${draft.note8Labels[k]} (${py})`}
                            onChangePence={(next) =>
                              setComps((prev) => {
                                const nextMap = { ...(prev.priorNote8 ?? {}) };
                                if (next && next > 0) nextMap[k] = next;
                                else delete nextMap[k];
                                const sum = Object.values(nextMap).reduce(
                                  (s, v) => s + v,
                                  0,
                                );
                                return {
                                  ...prev,
                                  priorNote8: nextMap,
                                  adminExpensesPence:
                                    sum > 0 ? sum : prev.adminExpensesPence,
                                };
                              })
                            }
                          />
                        </td>
                      ) : (
                        <td className="figures py-2 text-right text-ink-soft">
                          {priorVal != null ? gbp(priorVal) : "—"}
                        </td>
                      )
                    ) : null}
                  </tr>
                );
              })}
              {curAmortNote8 > 0 ? (
                <tr className="border-b border-line/60">
                  <td className="py-2 pr-4">Amortisation of intangible assets</td>
                  <td className="figures py-2 text-right tabular-nums">
                    {gbp(curAmortNote8)}
                  </td>
                  {showPriorYear ? (
                    <td className="figures py-2 text-right text-ink-soft">—</td>
                  ) : null}
                </tr>
              ) : null}
              {customExpenseRows.map(([label, amount]) => (
                <tr key={label} className="border-b border-line/60">
                  <td className="py-2 pr-4">{label}</td>
                  <td className="figures py-2 text-right tabular-nums">
                    {gbp(amount)}
                  </td>
                  {showPriorYear ? (
                    <td className="figures py-2 text-right text-ink-soft">—</td>
                  ) : null}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-2">Total expenditure</td>
                <td className="figures py-2 text-right tabular-nums">
                  {gbp(curAdminExpenses)}
                </td>
                {showPriorYear ? (
                  canEditPrior && editingCard === "note8" ? (
                    <td className="py-1.5 pl-2 text-right">
                      <MoneyInput
                        pence={comps.adminExpensesPence}
                        ariaLabel={`Total expenditure (${py})`}
                        onChangePence={(next) =>
                          setComps((prev) => ({
                            ...prev,
                            adminExpensesPence: next,
                          }))
                        }
                      />
                    </td>
                  ) : (
                    <td className="figures py-2 text-right text-ink-soft">
                      {comps.adminExpensesPence != null
                        ? gbp(comps.adminExpensesPence)
                        : "—"}
                    </td>
                  )
                ) : null}
              </tr>
            </tbody>
          </table>
          {!NOTE8_KEYS.some((k) => draft.note8[k]) &&
          customExpenseRows.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">
              No expense heads in this period yet.
            </p>
          ) : null}
          {canEditPrior && editingCard === "note8" ? (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary text-xs"
                disabled={pending}
                onClick={savePrior}
              >
                {pending ? "Saving…" : `Save ${py} figures`}
              </button>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}
