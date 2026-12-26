import {
  parseSecretarialScaleCount,
  SECRETARIAL_SCALE_MAX_COMPANIES,
  secretarialMonthlyPounds,
  secretarialScalePlanKey,
  secretarialStarterPlanKey,
} from "@/lib/company-secretarial";

export type AppleIapKind = "subs" | "inapp";

export type AppleIapProduct = {
  productId: string;
  planKey: string;
  label: string;
  period: string;
  kind: AppleIapKind;
  group:
    | "Practice"
    | "Self Assessment"
    | "VAT"
    | "Corporation Tax"
    | "Payroll"
    | "Company Secretarial";
  /** UK list price in whole pounds. The app shows the App Store price when StoreKit returns one. */
  pricePounds: number;
};

const FIXED_PRODUCTS: AppleIapProduct[] = [
  {
    productId: "uk.hydratax.solo.monthly",
    planKey: "practice:Solo",
    label: "Solo",
    period: "month",
    kind: "subs",
    group: "Practice",
    pricePounds: 29,
  },
  {
    productId: "uk.hydratax.solo.yearly",
    planKey: "practice:Solo:yearly",
    label: "Solo yearly",
    period: "year",
    kind: "subs",
    group: "Practice",
    pricePounds: 296,
  },
  {
    productId: "uk.hydratax.smallfirm.monthly",
    planKey: "practice:Practice",
    label: "Small Firm",
    period: "month",
    kind: "subs",
    group: "Practice",
    pricePounds: 79,
  },
  {
    productId: "uk.hydratax.smallfirm.yearly",
    planKey: "practice:Practice:yearly",
    label: "Small Firm yearly",
    period: "year",
    kind: "subs",
    group: "Practice",
    pricePounds: 806,
  },
  {
    productId: "uk.hydratax.sa.return",
    planKey: "self-assessment:1 SA return",
    label: "1 Self Assessment return",
    period: "return",
    kind: "inapp",
    group: "Self Assessment",
    pricePounds: 49,
  },
  {
    productId: "uk.hydratax.sa.pack.yearly",
    planKey: "self-assessment:SA practice pack",
    label: "Self Assessment practice pack",
    period: "year",
    kind: "subs",
    group: "Self Assessment",
    pricePounds: 499,
  },
  {
    productId: "uk.hydratax.vat.one.monthly",
    planKey: "vat:One company or sole trader",
    label: "VAT — one company or sole trader",
    period: "month",
    kind: "subs",
    group: "VAT",
    pricePounds: 19,
  },
  {
    productId: "uk.hydratax.vat.pack.monthly",
    planKey: "vat:VAT practice pack",
    label: "VAT practice pack",
    period: "month",
    kind: "subs",
    group: "VAT",
    pricePounds: 190,
  },
  {
    productId: "uk.hydratax.ct.return",
    planKey: "ct600:Per return",
    label: "Corporation Tax return",
    period: "filing",
    kind: "inapp",
    group: "Corporation Tax",
    pricePounds: 35,
  },
  {
    productId: "uk.hydratax.ct.pack.yearly",
    planKey: "ct600:CT practice pack",
    label: "Corporation Tax practice pack",
    period: "year",
    kind: "subs",
    group: "Corporation Tax",
    pricePounds: 350,
  },
  {
    productId: "uk.hydratax.payroll.one.monthly",
    planKey: "payroll:One employer",
    label: "PAYE — one employer",
    period: "month",
    kind: "subs",
    group: "Payroll",
    pricePounds: 19,
  },
  {
    productId: "uk.hydratax.payroll.pack.monthly",
    planKey: "payroll:Practice PAYE",
    label: "Practice PAYE",
    period: "month",
    kind: "subs",
    group: "Payroll",
    pricePounds: 190,
  },
  {
    productId: "uk.hydratax.secretarial.starter.monthly",
    planKey: secretarialStarterPlanKey(),
    label: "Company Secretarial — up to 10 companies",
    period: "month",
    kind: "subs",
    group: "Company Secretarial",
    pricePounds: 5,
  },
];

/** Band ceiling used by the website price: ceil(companies ÷ 10) × 10. */
export function secretarialScaleBand(companyCount: number): number {
  const n = Math.max(
    11,
    Math.min(SECRETARIAL_SCALE_MAX_COMPANIES, Math.floor(companyCount)),
  );
  return Math.ceil(n / 10) * 10;
}

export function secretarialScaleProductId(companyCount: number): string {
  return `uk.hydratax.secretarial.s${secretarialScaleBand(companyCount)}`;
}

function scaleBandProducts(): AppleIapProduct[] {
  const rows: AppleIapProduct[] = [];
  for (let band = 20; band <= SECRETARIAL_SCALE_MAX_COMPANIES; band += 10) {
    rows.push({
      productId: `uk.hydratax.secretarial.s${band}`,
      planKey: secretarialScalePlanKey(band),
      label: `Company Secretarial — up to ${band} companies`,
      period: "month",
      kind: "subs",
      group: "Company Secretarial",
      pricePounds: secretarialMonthlyPounds(band),
    });
  }
  return rows;
}

/**
 * App Store products for the website plans sold in the iOS app.
 * Company Secretarial above 10 companies uses one product per £5 band,
 * matching ceil(companies ÷ 10) × £5.
 */
export const APPLE_IAP_PRODUCTS: AppleIapProduct[] = [
  ...FIXED_PRODUCTS,
  ...scaleBandProducts(),
];

export const APPLE_IAP_FIXED_PRODUCT_IDS = FIXED_PRODUCTS.map((p) => p.productId);

export const APPLE_IAP_PRODUCT_IDS = APPLE_IAP_PRODUCTS.map((p) => p.productId);

export function appleProductForId(productId: string): AppleIapProduct | null {
  return APPLE_IAP_PRODUCTS.find((p) => p.productId === productId) ?? null;
}

export function planKeyForAppleProduct(productId: string): string | null {
  return appleProductForId(productId)?.planKey ?? null;
}

export function isSecretarialScaleProduct(productId: string): boolean {
  return /^uk\.hydratax\.secretarial\.s\d+$/.test(productId);
}

/** Exact company count for a scale purchase, if the count belongs to this band product. */
export function planKeyForApplePurchase(
  productId: string,
  companyCount?: number | null,
): string | null {
  const product = appleProductForId(productId);
  if (!product) return null;
  if (!isSecretarialScaleProduct(productId)) return product.planKey;
  if (companyCount == null) return product.planKey;
  const count = Math.floor(companyCount);
  if (secretarialScaleProductId(count) !== productId) return null;
  return secretarialScalePlanKey(count);
}

export function scaleBandForPlanKey(planKey: string): number | null {
  const count = parseSecretarialScaleCount(planKey);
  return count == null ? null : secretarialScaleBand(count);
}

export function isAppleSubscriptionId(id: string | null | undefined): boolean {
  return Boolean(id?.startsWith("apple:"));
}

export function isAppleAccountToken(value: string | null | undefined): boolean {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}
