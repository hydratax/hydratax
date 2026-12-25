import Link from "next/link";
import type { ReactNode } from "react";

function LogoBadge({
  children,
  bg = "#ffffff",
  border = "#e2e8f0",
}: {
  children: ReactNode;
  bg?: string;
  border?: string;
}) {
  return (
    <span
      style={{ backgroundColor: bg, borderColor: border }}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

/* ── Recognizable UK bank, government & accounting vector marks ── */

function HmrcIcon() {
  return (
    <LogoBadge bg="#f0f9f4" border="#bbf7d0">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3L3.5 7.5V9H20.5V7.5L12 3Z"
          fill="#00703c"
        />
        <path
          d="M5.5 11V17.5M9.8 11V17.5M14.2 11V17.5M18.5 11V17.5"
          stroke="#00703c"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M3.5 19.5H20.5"
          stroke="#00703c"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </LogoBadge>
  );
}

function CompaniesHouseIcon() {
  return (
    <LogoBadge bg="#eff6ff" border="#bfdbfe">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <rect x="4" y="5" width="16" height="14" rx="2" stroke="#1d70b8" strokeWidth="1.8" />
        <path d="M8 9H16M8 12.5H16M8 16H12.5" stroke="#1d70b8" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </LogoBadge>
  );
}

function HsbcLogo() {
  return (
    <LogoBadge bg="#ffffff">
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
        <polygon points="16,8 24,16 16,24 8,16" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.5" />
        <polygon points="4,16 10,10 10,22" fill="#db0011" />
        <polygon points="28,16 22,10 22,22" fill="#db0011" />
        <polygon points="10,10 22,10 16,16" fill="#db0011" />
        <polygon points="10,22 22,22 16,16" fill="#db0011" />
      </svg>
    </LogoBadge>
  );
}

function BarclaysLogo() {
  return (
    <LogoBadge bg="#f0faff" border="#bae6fd">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 4C9.5 6.8 6.2 8.2 3.5 8.5C5 11.4 7.3 13 9.5 13.6L8 19.5L12 16.8L16 19.5L14.5 13.6C16.7 13 19 11.4 20.5 8.5C17.8 8.2 14.5 6.8 12 4Z"
          fill="#00aeef"
        />
      </svg>
    </LogoBadge>
  );
}

function NatwestLogo() {
  return (
    <LogoBadge bg="#faf5ff" border="#e9d5ff">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <polygon points="12,3.5 16.5,11 7.5,11" fill="#5a287d" />
        <polygon points="5,18.5 9.5,11 14,18.5" fill="#e11d48" />
        <polygon points="19,18.5 14.5,11 10,18.5" fill="#42145f" opacity="0.9" />
      </svg>
    </LogoBadge>
  );
}

function LloydsLogo() {
  return (
    <LogoBadge bg="#ecfdf5" border="#a7f3d0">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3.5L5 6.5V12C5 16.2 8 19.4 12 20.8C16 19.4 19 16.2 19 12V6.5L12 3.5Z"
          fill="#006a4d"
        />
        <path
          d="M9.5 12.2L11.2 14L15 10"
          stroke="#ffffff"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </LogoBadge>
  );
}

function MonzoLogo() {
  return (
    <LogoBadge bg="#ffffff">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <polygon points="3.5,8 7.5,4.5 12,11 12,19.5 3.5,14.5" fill="#14233c" />
        <polygon points="20.5,8 16.5,4.5 12,11 12,19.5 20.5,14.5" fill="#e34a5f" />
        <polygon points="7.5,4.5 12,11 9.5,14 3.5,8" fill="#118ab2" />
        <polygon points="16.5,4.5 12,11 14.5,14 20.5,8" fill="#e9c46a" />
      </svg>
    </LogoBadge>
  );
}

function StarlingLogo() {
  return (
    <LogoBadge bg="#6935d3" border="#5b21b6">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M8.5 7.5A5.5 5.5 0 0 1 16.5 12"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M15.5 16.5A5.5 5.5 0 0 1 7.5 12"
          stroke="#48d1cc"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </LogoBadge>
  );
}

function RevolutLogo() {
  return (
    <LogoBadge bg="#0f172a" border="#0f172a">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <path
          d="M6.5 4.5H13.5C16.8 4.5 19 6.5 19 9.5C19 12.1 17.3 13.9 14.7 14.3L19.2 20H15L11 14.5H9.8V20H6.5V4.5ZM9.8 7.5V11.6H13.2C14.7 11.6 15.6 10.8 15.6 9.5C15.6 8.3 14.7 7.5 13.2 7.5H9.8Z"
          fill="#ffffff"
        />
      </svg>
    </LogoBadge>
  );
}

function SantanderLogo() {
  return (
    <LogoBadge bg="#fef2f2" border="#fecaca">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M12.2 4.5C13.6 7 11.2 8.7 12.6 11.2C13.5 12.8 15.5 13.2 15.5 15.5C15.5 17.9 13.6 19.5 11.5 19.5C9.1 19.5 7.5 17.7 7.5 15.5C7.5 13.4 9.2 12.1 9.6 10.1C9.9 8.6 9.1 7.3 9.1 7.3C10.9 8.1 11.4 9.5 11.4 9.5C10.6 7.4 11.2 5.7 12.2 4.5Z"
          fill="#ec0000"
        />
      </svg>
    </LogoBadge>
  );
}

function XeroLogo() {
  return (
    <LogoBadge bg="#13b5ea" border="#0ea5e9">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
        <path
          d="M6.5 8.5L11.5 15.5M11.5 8.5L6.5 15.5"
          stroke="#ffffff"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="16.5" cy="12" r="2.8" stroke="#ffffff" strokeWidth="2.1" />
      </svg>
    </LogoBadge>
  );
}

function QuickBooksLogo() {
  return (
    <LogoBadge bg="#2ca01c" border="#228615">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
        <circle cx="9" cy="12" r="3" stroke="#ffffff" strokeWidth="2" />
        <path d="M12 12V18" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="15.5" cy="12" r="3" stroke="#ffffff" strokeWidth="2" />
        <path d="M12.5 6V12" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </LogoBadge>
  );
}

/* ── Minimal stroke icons for built-in tools without a third-party brand ── */

function ScannerIcon() {
  return (
    <LogoBadge bg="#f8fafc">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7V5a2 2 0 0 1 2-2h2" />
        <path d="M17 3h2a2 2 0 0 1 2 2v2" />
        <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
        <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
        <line x1="7" y1="12" x2="17" y2="12" />
      </svg>
    </LogoBadge>
  );
}

function PdfFileIcon() {
  return (
    <LogoBadge bg="#f8fafc">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <path d="M9 15l2 2 4-4" />
      </svg>
    </LogoBadge>
  );
}

function PayrollIcon() {
  return (
    <LogoBadge bg="#f8fafc">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M6 12h.01M18 12h.01" />
      </svg>
    </LogoBadge>
  );
}

function PensionIcon() {
  return (
    <LogoBadge bg="#f8fafc">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    </LogoBadge>
  );
}

function OpenBankingIcon() {
  return (
    <LogoBadge bg="#f0f9ff" border="#bae6fd">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
        <path d="M16 16h5v5" />
      </svg>
    </LogoBadge>
  );
}

type EcosystemItem = {
  name: string;
  detail: string;
  icon: ReactNode;
};

type IntegrationTier = {
  title: string;
  tag: "CORE" | "BUILT-IN" | "ROADMAP";
  subtitle: string;
  items: EcosystemItem[];
};

const INTEGRATION_TIERS: IntegrationTier[] = [
  {
    title: "Direct UK Government Filing",
    tag: "CORE",
    subtitle: "Submit directly from one workspace without rekeying into portals.",
    items: [
      {
        name: "HMRC Self Assessment",
        detail: "SA100, SA102, SA103 & SA105",
        icon: <HmrcIcon />,
      },
      {
        name: "HMRC Corporation Tax",
        detail: "CT600 & tax computations",
        icon: <HmrcIcon />,
      },
      {
        name: "HMRC MTD VAT",
        detail: "Quarterly VAT returns",
        icon: <HmrcIcon />,
      },
      {
        name: "HMRC PAYE RTI",
        detail: "FPS, EPS, P32, P60 & P45",
        icon: <HmrcIcon />,
      },
      {
        name: "Companies House",
        detail: "FRS 105 iXBRL & CS01",
        icon: <CompaniesHouseIcon />,
      },
    ],
  },
  {
    title: "UK Banks & Statements",
    tag: "CORE",
    subtitle: "Upload PDF, CSV, Excel or scanned statements with balance checks.",
    items: [
      {
        name: "Barclays",
        detail: "PDF & Print Transactions",
        icon: <BarclaysLogo />,
      },
      {
        name: "HSBC",
        detail: "Business & Personal",
        icon: <HsbcLogo />,
      },
      {
        name: "Lloyds & Halifax",
        detail: "PDF & CSV statements",
        icon: <LloydsLogo />,
      },
      {
        name: "NatWest & RBS",
        detail: "PDF & CSV statements",
        icon: <NatwestLogo />,
      },
      {
        name: "Monzo",
        detail: "CSV & PDF exports",
        icon: <MonzoLogo />,
      },
      {
        name: "Starling Bank",
        detail: "Business & Personal",
        icon: <StarlingLogo />,
      },
      {
        name: "Revolut",
        detail: "CSV & PDF exports",
        icon: <RevolutLogo />,
      },
      {
        name: "Santander & Tide",
        detail: "Multi-layout parser",
        icon: <SantanderLogo />,
      },
    ],
  },
  {
    title: "Documents & Payroll Tools",
    tag: "BUILT-IN",
    subtitle: "Everything stays attached to the client or personal tax year.",
    items: [
      {
        name: "P60 & P45 Scanner",
        detail: "Auto-fills SA102 boxes",
        icon: <ScannerIcon />,
      },
      {
        name: "SA302 & Official PDFs",
        detail: "Ready to email or print",
        icon: <PdfFileIcon />,
      },
      {
        name: "Payslips & BACS",
        detail: "Employer payroll runs",
        icon: <PayrollIcon />,
      },
      {
        name: "Workplace Pensions",
        detail: "NEST & auto-enrolment",
        icon: <PensionIcon />,
      },
    ],
  },
  {
    title: "Live Feeds & Cloud Accounting",
    tag: "ROADMAP",
    subtitle: "Expanding automatic sync so books update themselves.",
    items: [
      {
        name: "Open Banking",
        detail: "Read-only live bank feeds",
        icon: <OpenBankingIcon />,
      },
      {
        name: "Xero Import",
        detail: "Trial balance & ledger pull",
        icon: <XeroLogo />,
      },
      {
        name: "QuickBooks Import",
        detail: "Trial balance & ledger pull",
        icon: <QuickBooksLogo />,
      },
    ],
  },
];

const STANDARDS_LEFT = [
  "Official GOV.UK 2025–26 & 2026–27 tax bands and allowances",
  "Self Assessment SA302 tax, Class 4 NIC & payments on account",
  "Corporation Tax small profits (19%), main (25%) & marginal relief",
  "Every submission validated before it leaves your desk",
] as const;

const STANDARDS_RIGHT = [
  "FRS 105 (micro) & FRS 102 Section 1A statutory balance sheets",
  "Integer-pence ledger maths with zero floating-point drift",
  "Bank opening-to-closing reconciliation check on every upload",
  "Timestamped receipts & client documents stored per tax year",
] as const;

export function EcosystemCanvas() {
  return (
    <section
      aria-label="UK tax ecosystem, integrations and standards"
      className="bg-white py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
            Connected UK tax ecosystem
          </p>
          <h2 className="display mt-2 text-3xl text-ink md:text-5xl">
            UK bank statements, HMRC returns and Companies House in one desk.
          </h2>
          <p className="mt-3 text-base text-ink-soft md:text-lg">
            Stop stitching together spreadsheets, PDF converters and separate
            filing tools.
          </p>
        </div>

        {/* Layered Integration Grid */}
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          {INTEGRATION_TIERS.map((tier) => (
            <div
              key={tier.title}
              style={{
                background:
                  tier.tag === "CORE"
                    ? "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)"
                    : "linear-gradient(180deg, #ffffff 0%, #f9fafb 100%)",
                boxShadow:
                  "inset 0 1px 0 rgba(255,255,255,0.98), 0 18px 42px -30px rgba(15,23,42,0.16)",
              }}
              className="rounded-3xl border border-line/90 p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="display text-xl text-ink">{tier.title}</h3>
                <span
                  className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.1em] ${
                    tier.tag === "CORE"
                      ? "bg-sea text-white"
                      : tier.tag === "BUILT-IN"
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {tier.tag}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-ink-soft">{tier.subtitle}</p>

              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                {tier.items.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center gap-3 rounded-2xl border border-line/80 bg-white px-3.5 py-2.5 transition hover:border-sea/35"
                  >
                    {item.icon}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-tight text-ink">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs leading-tight text-ink-soft">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Built to HMRC & Accountant Standard */}
        <div
          style={{ backgroundColor: "#fafafa" }}
          className="mt-14 rounded-3xl border border-line p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-sea">
                Tested to UK accountant standard
              </p>
              <h3 className="display mt-1 text-2xl text-ink sm:text-3xl">
                Every figure ties back to the source.
              </h3>
            </div>
            <Link href="/pricing" className="btn btn-primary text-sm">
              See plans &amp; pricing
            </Link>
          </div>

          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-white p-5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-sea">
                HMRC Tax Accuracy
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">
                Is the tax calculation right?
              </p>
              <ul className="mt-3.5 space-y-2.5 text-sm text-ink-soft">
                {STANDARDS_LEFT.map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <span className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-800">
                      ✓
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-line bg-white p-5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-sea">
                Accounting Integrity
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">
                Does it stand up to review?
              </p>
              <ul className="mt-3.5 space-y-2.5 text-sm text-ink-soft">
                {STANDARDS_RIGHT.map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <span className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-800">
                      ✓
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
