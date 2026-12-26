"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NativePurchases, PURCHASE_TYPE } from "@capgo/native-purchases";
import {
  APPLE_IAP_FIXED_PRODUCT_IDS,
  appleProductForId,
  isAppleAccountToken,
  secretarialScaleProductId,
  type AppleIapProduct,
} from "@/lib/apple-iap";
import {
  COMPANIES_HOUSE_SERVICES,
  CUSTOM_PLAN_MAX_CLIENTS,
  CUSTOM_PLAN_MIN_CLIENTS,
  CUSTOM_PLAN_MODULES,
  customModuleAmountPounds,
  customModuleEffectiveRatePounds,
  customPlanAmountPounds,
  formatGBP,
  hydraTotal,
  PRICING_SECTIONS,
  yearlyAmountPoundsFromMonthly,
  yearlySavingsPoundsFromMonthly,
  YEARLY_MARKETING_LINE,
  type CustomModuleId,
  type CustomModuleSelection,
} from "@/lib/pricing";
import {
  SECRETARIAL_BAND_SIZE,
  SECRETARIAL_PRICE_PER_BAND_POUNDS,
  SECRETARIAL_SCALE_MAX_COMPANIES,
  SECRETARIAL_SCALE_MIN_COMPANIES,
  formatSecretarialPriceLine,
  secretarialMonthlyPounds,
} from "@/lib/company-secretarial";

type StoreProduct = {
  identifier: string;
  title: string;
  priceString: string;
};

type Section = (typeof PRICING_SECTIONS)[number];
type Plan = Section["plans"][number];

const PLAN_PRODUCTS: Record<string, { month?: string; year?: string; once?: string }> = {
  "Solo": { month: "uk.hydratax.solo.monthly", year: "uk.hydratax.solo.yearly" },
  "Small Firm": {
    month: "uk.hydratax.smallfirm.monthly",
    year: "uk.hydratax.smallfirm.yearly",
  },
  "1 SA return": { once: "uk.hydratax.sa.return" },
  "SA practice pack": { once: "uk.hydratax.sa.pack.yearly" },
  "One company or sole trader": { month: "uk.hydratax.vat.one.monthly" },
  "VAT practice pack": { month: "uk.hydratax.vat.pack.monthly" },
  "Per return": { once: "uk.hydratax.ct.return" },
  "CT practice pack": { once: "uk.hydratax.ct.pack.yearly" },
  "One employer": { month: "uk.hydratax.payroll.one.monthly" },
  "Practice PAYE": { month: "uk.hydratax.payroll.pack.monthly" },
  "Up to 10 companies": { month: "uk.hydratax.secretarial.starter.monthly" },
};

async function activate(jws: string, companyCount?: number) {
  const response = await fetch("/api/apple/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jws, companyCount }),
  });
  return response.ok;
}

function storeKitReady() {
  if (typeof window === "undefined") return false;
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

async function loadProducts(ids: string[], kind: AppleIapProduct["kind"]) {
  if (ids.length === 0 || !storeKitReady()) return [] as StoreProduct[];
  const { products } = await NativePurchases.getProducts({
    productIdentifiers: ids,
    productType: kind === "subs" ? PURCHASE_TYPE.SUBS : PURCHASE_TYPE.INAPP,
  });
  return products.map((row) => ({
    identifier: row.identifier,
    title: row.title,
    priceString: row.priceString,
  }));
}

export function NativeSubscribePanel({ accountToken }: { accountToken: string }) {
  const router = useRouter();
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string>(PRICING_SECTIONS[0].id);
  const token = isAppleAccountToken(accountToken) ? accountToken : undefined;

  useEffect(() => {
    let cancelled = false;
    const fixed = APPLE_IAP_FIXED_PRODUCT_IDS;
    const subs = fixed.filter((id) => appleProductForId(id)?.kind === "subs");
    const items = fixed.filter((id) => appleProductForId(id)?.kind === "inapp");
    void Promise.all([loadProducts(subs, "subs"), loadProducts(items, "inapp")])
      .then((rows) => {
        if (!cancelled) setProducts(rows.flat());
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const section = useMemo(
    () => PRICING_SECTIONS.find((row) => row.id === activeId) ?? PRICING_SECTIONS[0],
    [activeId],
  );

  const remember = useCallback((rows: StoreProduct[]) => {
    setProducts((prev) => {
      const next = [...prev];
      for (const row of rows) {
        const index = next.findIndex((item) => item.identifier === row.identifier);
        if (index >= 0) next[index] = row;
        else next.push(row);
      }
      return next;
    });
  }, []);

  async function buy(productId: string, companyCount?: number) {
    const plan = appleProductForId(productId);
    if (!plan || busy || !storeKitReady()) return;
    setBusy(productId);
    try {
      const transaction = await NativePurchases.purchaseProduct({
        productIdentifier: productId,
        productType: plan.kind === "subs" ? PURCHASE_TYPE.SUBS : PURCHASE_TYPE.INAPP,
        appAccountToken: token,
      });
      if (!transaction.jwsRepresentation) return;
      const ok = await activate(transaction.jwsRepresentation, companyCount);
      if (ok) {
        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      /* Store sheet cancelled or unavailable: leave the screen unchanged. */
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (busy || !storeKitReady()) return;
    setBusy("restore");
    try {
      await NativePurchases.restorePurchases();
      const [subs, items] = await Promise.all([
        NativePurchases.getPurchases({
          productType: PURCHASE_TYPE.SUBS,
          onlyCurrentEntitlements: true,
        }),
        NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP }),
      ]);
      let restored = false;
      for (const purchase of [...subs.purchases, ...items.purchases]) {
        if (!purchase.jwsRepresentation) continue;
        if (purchase.isActive === false) continue;
        if (await activate(purchase.jwsRepresentation)) restored = true;
      }
      if (restored) {
        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      /* Leave the screen unchanged. */
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <nav
        className="pricing-rail"
        aria-label="Pricing categories"
        role="tablist"
      >
        {PRICING_SECTIONS.map((row) => {
          const active = row.id === activeId;
          return (
            <button
              key={row.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveId(row.id)}
              className={`pricing-rail__item ${active ? "is-active" : ""}`}
            >
              {row.title}
            </button>
          );
        })}
      </nav>

      <div>
        <h2 className="display text-3xl text-ink">{section.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {section.id === "practice"
            ? "Solo for one client. Small Firm covers 2 to 10 clients."
            : section.subtitle}
        </p>
        {section.id === "practice" ? (
          <p className="pricing-yearly-banner mt-4">{YEARLY_MARKETING_LINE}</p>
        ) : null}
      </div>

      {section.id === "companies-house" ? (
        <CompaniesHouseCards />
      ) : (
        <div className="grid items-stretch gap-4">
          {section.plans.map((plan) => {
            if ("customBuilder" in plan && plan.customBuilder) {
              return <EnterpriseCard key={plan.name} plan={plan} />;
            }
            if ("secretarialScaleBuilder" in plan && plan.secretarialScaleBuilder) {
              return (
                <ScaleCard
                  key={plan.name}
                  plan={plan}
                  products={products}
                  busy={busy}
                  onLoaded={remember}
                  onBuy={buy}
                />
              );
            }
            return (
              <FixedCard
                key={plan.name}
                section={section}
                plan={plan}
                products={products}
                busy={busy}
                onBuy={buy}
              />
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className="btn btn-ghost w-full"
          disabled={busy !== null}
          onClick={() => void restore()}
        >
          {busy === "restore" ? "Restoring…" : "Restore purchases"}
        </button>
        <button
          type="button"
          className="btn btn-ghost w-full"
          disabled={busy !== null}
          onClick={() => {
            if (!storeKitReady()) return;
            void NativePurchases.manageSubscriptions().catch(() => undefined);
          }}
        >
          Manage subscription
        </button>
      </div>
      <p className="text-sm text-ink-soft">
        Payment is charged to your Apple Account. Subscriptions renew until you
        cancel them in your Apple Account settings.{" "}
        <Link href="/terms" className="font-semibold text-sea">
          Terms of Use
        </Link>
        {" · "}
        <Link href="/privacy" className="font-semibold text-sea">
          Privacy Notice
        </Link>
      </p>
    </div>
  );
}

function FeatureList({ features }: { features: readonly string[] }) {
  return (
    <details className="mt-4 rounded-lg border border-line bg-paper/60 px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold text-ink">
        Features
      </summary>
      <ul className="mt-3 space-y-2 text-sm text-ink-soft">
        {features.map((feature) => (
          <li key={feature} className="flex gap-2.5">
            <span className="mt-0.5 text-sea" aria-hidden>
              ✓
            </span>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PriceBlock({
  amount,
  period,
  note,
}: {
  amount: string;
  period: string;
  note?: string | null;
}) {
  return (
    <div className="mt-4">
      <p className="price-figure">
        <span className="price-amount">{amount}</span>
        <span className="price-period">{period}</span>
      </p>
      {note ? (
        <p className="mt-1 text-xs text-ink-soft">{note}</p>
      ) : null}
    </div>
  );
}

function FixedCard({
  section,
  plan,
  products,
  busy,
  onBuy,
}: {
  section: Section;
  plan: Plan;
  products: StoreProduct[];
  busy: string | null;
  onBuy: (productId: string) => void;
}) {
  const mapping = PLAN_PRODUCTS[plan.name];
  const canToggle = Boolean(mapping?.month && mapping?.year);
  const [billing, setBilling] = useState<"month" | "year">("month");
  const productId =
    mapping?.once ?? (billing === "year" ? mapping?.year : mapping?.month) ?? "";
  const catalog = productId ? appleProductForId(productId) : null;
  const store = products.find((row) => row.identifier === productId);
  const yearly = canToggle && billing === "year";
  const pounds = yearly
    ? yearlyAmountPoundsFromMonthly(plan.price)
    : plan.price;
  const period = yearly ? "/year" : plan.period;
  const isSmallFirm =
    section.id === "practice" &&
    "checkoutKey" in plan &&
    plan.checkoutKey === "Practice";
  const recurring = catalog?.kind === "subs";

  return (
    <article
      className={`pricing-plan flex h-full flex-col ${plan.highlighted ? "is-featured" : ""}`}
    >
      {canToggle ? (
        <div className="mb-2 flex justify-end">
          <div
            className="inline-flex rounded-full border border-line bg-paper p-0.5"
            role="group"
            aria-label={`Billing period for ${plan.name}`}
          >
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                billing === "month" ? "bg-sea text-white" : "text-ink-soft"
              }`}
              onClick={() => setBilling("month")}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                billing === "year" ? "bg-sea text-white" : "text-ink-soft"
              }`}
              onClick={() => setBilling("year")}
            >
              Yearly · 15% off
            </button>
          </div>
        </div>
      ) : null}
      <div className="pricing-plan__badge-slot">
        {plan.highlighted ? (
          <span className="pricing-plan__badge">
            Most chosen
          </span>
        ) : (
          <span className="pricing-plan__badge pricing-plan__badge--ghost" aria-hidden>
            &nbsp;
          </span>
        )}
      </div>
      <h3 className="display text-2xl text-ink">{plan.name}</h3>
      {plan.blurb ? (
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {isSmallFirm
            ? "For firms with 2 to 10 clients."
            : plan.blurb}
        </p>
      ) : null}
      <PriceBlock
        amount={store?.priceString ?? formatGBP(pounds)}
        period={period}
        note={
          yearly
            ? `${formatGBP(plan.price * 12)} · save ${formatGBP(yearlySavingsPoundsFromMonthly(plan.price))} · almost 2 months free`
            : null
        }
      />
      <FeatureList
        features={plan.features.filter(
          (feature) =>
            feature !== "7-day free trial" && feature !== "Prepare during trial",
        )}
      />
      <div className="mt-auto pt-5">
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={!store || busy !== null || !productId}
          onClick={() => onBuy(productId)}
        >
          {busy === productId ? "Opening…" : recurring ? "Subscribe" : "Buy"}
        </button>
      </div>
    </article>
  );
}

function ScaleCard({
  plan,
  products,
  busy,
  onLoaded,
  onBuy,
}: {
  plan: Plan;
  products: StoreProduct[];
  busy: string | null;
  onLoaded: (rows: StoreProduct[]) => void;
  onBuy: (productId: string, companyCount?: number) => void;
}) {
  const [companies, setCompanies] = useState(SECRETARIAL_SCALE_MIN_COMPANIES);
  const monthly = secretarialMonthlyPounds(companies);
  const productId = secretarialScaleProductId(companies);
  const store = products.find((row) => row.identifier === productId);

  useEffect(() => {
    let cancelled = false;
    void loadProducts([productId], "subs")
      .then((rows) => {
        if (!cancelled) onLoaded(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [productId, onLoaded]);

  return (
    <article className="pricing-plan flex h-full flex-col">
      <div className="pricing-plan__badge-slot">
        <span className="pricing-plan__badge pricing-plan__badge--ghost" aria-hidden>
          &nbsp;
        </span>
      </div>
      <h3 className="display text-2xl text-ink">{plan.name}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        £5 a month for each 10 companies.
      </p>
      <PriceBlock
        amount={store?.priceString ?? formatGBP(monthly)}
        period="/month"
        note={formatSecretarialPriceLine(companies)}
      />
      <label className="mt-4 block text-sm text-ink-soft">
        Limited companies
        <input
          type="number"
          min={SECRETARIAL_SCALE_MIN_COMPANIES}
          max={SECRETARIAL_SCALE_MAX_COMPANIES}
          step={1}
          value={companies}
          onChange={(event) => {
            const n = Math.floor(Number(event.target.value));
            if (!Number.isFinite(n)) return;
            setCompanies(
              Math.max(
                SECRETARIAL_SCALE_MIN_COMPANIES,
                Math.min(SECRETARIAL_SCALE_MAX_COMPANIES, n),
              ),
            );
          }}
          className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-ink"
        />
      </label>
      <p className="mt-2 text-xs leading-relaxed text-ink-soft">
        Each {SECRETARIAL_BAND_SIZE} companies is{" "}
        {formatGBP(SECRETARIAL_PRICE_PER_BAND_POUNDS)}/month.
      </p>
      <FeatureList
        features={plan.features.filter(
          (feature) => !feature.startsWith("Formula:"),
        )}
      />
      <div className="mt-auto pt-5">
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={!store || busy !== null}
          onClick={() => onBuy(productId, companies)}
        >
          {busy === productId ? "Opening…" : "Subscribe"}
        </button>
      </div>
    </article>
  );
}

function EnterpriseCard({ plan }: { plan: Plan }) {
  const [billing, setBilling] = useState<"month" | "year">("month");
  const [modules, setModules] = useState<CustomModuleSelection[]>([]);
  const monthlyTotal = customPlanAmountPounds({ modules });
  const total =
    billing === "year"
      ? yearlyAmountPoundsFromMonthly(monthlyTotal)
      : monthlyTotal;
  const canPrice = modules.length > 0;

  function isModuleOn(id: CustomModuleId) {
    return modules.some((row) => row.id === id);
  }

  function clientsFor(id: CustomModuleId) {
    return modules.find((row) => row.id === id)?.clients ?? CUSTOM_PLAN_MIN_CLIENTS;
  }

  function toggleModule(id: CustomModuleId) {
    setModules((prev) =>
      prev.some((row) => row.id === id)
        ? prev.filter((row) => row.id !== id)
        : [...prev, { id, clients: CUSTOM_PLAN_MIN_CLIENTS }],
    );
  }

  function setClients(id: CustomModuleId, clients: number) {
    const n = Math.max(
      CUSTOM_PLAN_MIN_CLIENTS,
      Math.min(CUSTOM_PLAN_MAX_CLIENTS, Math.floor(clients) || CUSTOM_PLAN_MIN_CLIENTS),
    );
    setModules((prev) =>
      prev.map((row) => (row.id === id ? { ...row, clients: n } : row)),
    );
  }

  return (
    <article className="pricing-plan is-featured flex h-full flex-col">
      <div className="mb-2 flex justify-end">
        <div
          className="inline-flex rounded-full border border-line bg-paper p-0.5"
          role="group"
          aria-label="Billing period for Enterprise"
        >
          <button
            type="button"
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              billing === "month" ? "bg-sea text-white" : "text-ink-soft"
            }`}
            onClick={() => setBilling("month")}
          >
            Monthly
          </button>
          <button
            type="button"
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              billing === "year" ? "bg-sea text-white" : "text-ink-soft"
            }`}
            onClick={() => setBilling("year")}
          >
            Yearly · 15% off
          </button>
        </div>
      </div>
      <div className="pricing-plan__badge-slot">
        <span className="pricing-plan__badge pricing-plan__badge--ghost" aria-hidden>
          &nbsp;
        </span>
      </div>
      <h3 className="display text-2xl text-ink">{plan.name}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">{plan.blurb}</p>
      <PriceBlock
        amount={canPrice ? formatGBP(total) : "—"}
        period={billing === "year" ? "/year" : "/month"}
        note={
          canPrice && billing === "year"
            ? `save ${formatGBP(yearlySavingsPoundsFromMonthly(monthlyTotal))}`
            : canPrice
              ? null
              : "Pick modules to see your price"
        }
      />
      <fieldset className="mt-4 space-y-2">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">
          HMRC services
        </legend>
        {CUSTOM_PLAN_MODULES.map((mod) => {
          const on = isModuleOn(mod.id);
          const clients = clientsFor(mod.id);
          const lineTotal = on ? customModuleAmountPounds(mod.id, clients) : 0;
          const rate = on
            ? customModuleEffectiveRatePounds(mod.id, clients)
            : mod.pricePerClient;
          return (
            <div
              key={mod.id}
              className={`rounded-lg border px-3 py-2 text-sm ${
                on ? "border-sea bg-sea/5" : "border-line bg-white"
              }`}
            >
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={on}
                  onChange={() => toggleModule(mod.id)}
                />
                <span>
                  <span className="font-semibold text-ink">{mod.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-soft">
                    {mod.blurb}
                  </span>
                </span>
              </label>
              {on ? (
                <label className="mt-2 block pl-6 text-xs text-ink-soft">
                  Number of clients
                  <input
                    type="number"
                    min={CUSTOM_PLAN_MIN_CLIENTS}
                    max={CUSTOM_PLAN_MAX_CLIENTS}
                    value={clients}
                    onChange={(event) =>
                      setClients(mod.id, Number(event.target.value))
                    }
                    className="mt-1 w-24 rounded-md border border-line bg-white px-2 py-1 text-sm text-ink"
                  />
                  <span className="mt-1 block">
                    {formatGBP(lineTotal)} · {rate.toFixed(2)}/client
                  </span>
                </label>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      <FeatureList
        features={plan.features.filter(
          (feature) =>
            feature !== "7-day free trial" &&
            feature !== "No desk fee after trial — modules only",
        )}
      />
      <div className="mt-auto pt-5">
        <button type="button" className="btn btn-primary w-full" disabled>
          Subscribe
        </button>
      </div>
    </article>
  );
}

function CompaniesHouseCards() {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-ink-soft">
        One price per filing for individuals — Companies House fee plus Hydra
        software fee. Small Firm and Enterprise desks include unlimited
        confirmation statements and annual accounts.
      </p>
      {COMPANIES_HOUSE_SERVICES.map((service) => {
        const totalSolo = hydraTotal(service.chFeePounds, service.id, "solo");
        return (
          <article
            key={service.id}
            className={`pricing-plan flex h-full flex-col ${service.popular ? "is-featured" : ""}`}
          >
            {service.popular ? (
              <span className="pricing-plan__badge self-start">Popular</span>
            ) : null}
            <h3 className="display mt-3 text-xl text-ink">{service.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              {service.description}
            </p>
            <PriceBlock amount={formatGBP(totalSolo)} period="/filing" />
            <div className="mt-auto pt-5">
              <Link
                href={`/companies-house/${service.id}`}
                className="btn btn-primary w-full"
              >
                View details
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
