export type AssetClassKey = "fixtures" | "motor" | "plant" | "freehold";

export type DepMethod =
  | "straight_line"
  | "reducing_balance"
  | "double_declining"
  | "none";

export type ClassDepPolicy = {
  method: DepMethod;
  ratePercent: number;
};

export type DepPolicyMap = Record<AssetClassKey, ClassDepPolicy>;

export const DEP_METHOD_LABELS: Record<DepMethod, string> = {
  straight_line: "Straight line",
  reducing_balance: "Reducing balance",
  double_declining: "Double declining",
  none: "None (0%)",
};

export const DEFAULT_DEP_POLICY: DepPolicyMap = {
  fixtures: { method: "straight_line", ratePercent: 20 },
  motor: { method: "reducing_balance", ratePercent: 25 },
  plant: { method: "reducing_balance", ratePercent: 20 },
  freehold: { method: "none", ratePercent: 0 },
};

export function ledgerAssetClassToNote1Key(
  cls: "vehicle" | "equipment" | "fixtures" | "plant" | "other",
): AssetClassKey {
  if (cls === "vehicle") return "motor";
  if (cls === "plant") return "plant";
  return "fixtures";
}

export function depPolicyStorageKey(clientId: string) {
  return `hydratax:dep-policy:${clientId}`;
}

export const DEP_POLICY_EVENT = "hydratax:dep-policy-changed";

export function loadDepPolicy(clientId?: string | null): DepPolicyMap {
  if (typeof window === "undefined" || !clientId) {
    return { ...DEFAULT_DEP_POLICY };
  }
  try {
    const raw = window.localStorage.getItem(depPolicyStorageKey(clientId));
    if (!raw) return { ...DEFAULT_DEP_POLICY };
    const parsed = JSON.parse(raw) as Partial<DepPolicyMap>;
    return {
      fixtures: { ...DEFAULT_DEP_POLICY.fixtures, ...parsed.fixtures },
      motor: { ...DEFAULT_DEP_POLICY.motor, ...parsed.motor },
      plant: { ...DEFAULT_DEP_POLICY.plant, ...parsed.plant },
      freehold: { ...DEFAULT_DEP_POLICY.freehold, ...parsed.freehold },
    };
  } catch {
    return { ...DEFAULT_DEP_POLICY };
  }
}

export function saveDepPolicy(
  clientId: string | undefined | null,
  policy: DepPolicyMap,
) {
  if (typeof window === "undefined" || !clientId) return;
  try {
    window.localStorage.setItem(
      depPolicyStorageKey(clientId),
      JSON.stringify(policy),
    );
    window.dispatchEvent(
      new CustomEvent(DEP_POLICY_EVENT, { detail: { clientId, policy } }),
    );
  } catch {
    /* ignore */
  }
}
