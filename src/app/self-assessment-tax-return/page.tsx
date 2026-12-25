import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SaDeadlineCountdown } from "@/components/marketing/sa-deadline-countdown";
import { safeJsonLd } from "@/lib/json-ld";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

const SITE = siteUrl();

export const metadata: Metadata = {
  title:
    "File Self Assessment Online (2025–26) — 50% Off Until 31 Jan 2027",
  description:
    "Submit your 2025–26 UK Self Assessment (SA100) online yourself in minutes — no accountant needed. Instant SA302 tax calculation, direct HMRC filing, and 50% New Year 2027 discount with code NEWYEAR27 until 31 January 2027. Avoid the £100 HMRC late filing penalty.",
  keywords: [
    "Self Assessment tax return online UK",
    "file Self Assessment online",
    "Self Assessment deadline 31 January 2027",
    "submit SA100 online without accountant",
    "Self Assessment software UK",
    "SA100 online filing",
    "SA302 tax calculation",
    "avoid HMRC £100 late filing penalty",
    "sole trader tax return UK",
    "landlord Self Assessment SA105",
    "director Self Assessment return",
    "HMRC Self Assessment software 2025 26",
  ],
  alternates: { canonical: "/self-assessment-tax-return" },
  openGraph: {
    title:
      "File Your 2025–26 Self Assessment Online — 50% Off Until 31 Jan 2027 | HydraTax",
    description:
      "Submit your SA100 directly to HMRC without hassle before the 31 January 2027 deadline. Use code NEWYEAR27 for 50% off.",
    url: "/self-assessment-tax-return",
    type: "website",
    images: [
      {
        url: "/brand/og.png",
        width: 1200,
        height: 630,
        alt: "HydraTax Self Assessment Online Filing",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "File Self Assessment Online — 50% Off Until 31 Jan 2027",
    description:
      "Easy DIY UK Self Assessment (SA100) with instant SA302 calculation and direct HMRC submission. Code NEWYEAR27.",
    images: ["/brand/og.png"],
  },
};

const SA_FAQS = [
  {
    q: "When is the 2025–26 Self Assessment deadline?",
    a: "The online filing and payment deadline for the 2025–26 UK tax year (6 April 2025 to 5 April 2026) is midnight on 31 January 2027. Filing late triggers an automatic £100 HMRC penalty even if you owe no tax.",
  },
  {
    q: "Can I submit my Self Assessment myself without an accountant?",
    a: "Yes. HydraTax guides you step-by-step in plain English, calculates your Income Tax and Class 4 National Insurance automatically using official 2025–26 HMRC rates, generates your SA100 and SA302 PDFs, and submits directly to HMRC.",
  },
  {
    q: "How do I claim the 50% New Year 2027 discount?",
    a: "Sign up before 31 January 2027 and enter promo code NEWYEAR27 at checkout to receive 50% off your Self Assessment filing.",
  },
  {
    q: "Which Self Assessment pages does HydraTax support?",
    a: "HydraTax supports the main SA100 return plus SA102 (employment / P60), SA103 (self-employed sole trader income & expenses), SA105 (UK rental property), dividends, savings interest, pensions, student loans, and Gift Aid.",
  },
  {
    q: "What if I only have bank statements and haven't done my bookkeeping yet?",
    a: "You can upload PDF or CSV bank statements directly into HydraTax. Our bank categorisation automatically totals your business income and allowable expenses straight into your Self Assessment boxes.",
  },
  {
    q: "Do I get an SA302 tax calculation and HMRC receipt?",
    a: "Yes. Before you submit, you see your complete SA302 tax calculation showing tax due or refund. Once submitted, you get your official HMRC receipt and downloadable SA100 & SA302 PDFs immediately.",
  },
];

const PENALTY_TIERS = [
  { when: "1 day late (1 Feb 2027)", penalty: "£100 instant penalty", note: "Applies even if £0 tax is owed" },
  { when: "3 months late", penalty: "£10 per day (up to £900)", note: "Daily penalties stack automatically" },
  { when: "6 months late", penalty: "£300 or 5% of tax due", note: "Whichever is higher" },
  { when: "12 months late", penalty: "Further £300 or 5%", note: "Plus late-payment interest from HMRC" },
];

export default function SelfAssessmentLandingPage() {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: SA_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "HydraTax Self Assessment Online",
    applicationCategory: "FinanceApplication",
    operatingSystem: "Web",
    url: `${SITE}/self-assessment-tax-return`,
    description:
      "File your 2025–26 UK Self Assessment (SA100) online directly with HMRC. Instant SA302 calculation, bank statement import, and 50% New Year 2027 discount until 31 January 2027.",
    offers: {
      "@type": "Offer",
      priceCurrency: "GBP",
      price: "29.00",
      priceValidUntil: "2027-01-31",
      availability: "https://schema.org/InStock",
      url: `${SITE}/sign-up?plan=sa&promo=NEWYEAR27`,
    },
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE },
      {
        "@type": "ListItem",
        position: 2,
        name: "Self Assessment Tax Return",
        item: `${SITE}/self-assessment-tax-return`,
      },
    ],
  };

  return (
    <div className="min-h-screen bg-white text-ink">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd) }}
      />

      <SiteHeader />

      <main>
        {/* Hero */}
        <section className="border-b border-line bg-linear-to-b from-sand/60 via-white to-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
            <div className="mx-auto max-w-3xl text-center">
              <div className="flex justify-center">
                <SaDeadlineCountdown />
              </div>

              <h1 className="display mt-6 text-4xl leading-tight text-ink sm:text-5xl md:text-6xl">
                File your 2025–26 Self Assessment yourself in minutes
              </h1>

              <p className="mx-auto mt-5 max-w-2xl text-base text-ink-soft sm:text-lg">
                Skip the stress, spreadsheets, and hefty accountant bills. Enter
                your figures or upload bank statements, see your exact{" "}
                <strong>SA302 tax calculation</strong> instantly, and submit
                your <strong>SA100</strong> directly to HMRC before{" "}
                <strong>31 January 2027</strong>.
              </p>

              {/* Promo callout card */}
              <div className="mx-auto mt-7 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-sea/25 bg-sea/5 px-5 py-3 text-sm">
                <span className="rounded-md bg-sea px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white">
                  50% OFF · New Year 2027
                </span>
                <span className="text-ink">
                  Use code{" "}
                  <strong className="rounded bg-white px-2 py-0.5 font-mono text-sea shadow-xs">
                    NEWYEAR27
                  </strong>{" "}
                  until 31 January 2027
                </span>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/create-account?next=%2Fclients%3Fdesk%3Dsa&plan=self-assessment%3A1%20SA%20return"
                  className="btn btn-primary px-6 py-3.5 text-base font-semibold shadow-sm"
                >
                  Start Self Assessment (50% off) →
                </Link>
                <Link
                  href="/pricing?promo=NEWYEAR27"
                  className="btn btn-secondary px-6 py-3.5 text-base"
                >
                  See pricing
                </Link>
              </div>

              <p className="mt-4 text-xs text-ink-soft">
                Direct HMRC Gateway filing · Official 2025–26 UK tax rates ·
                Instant SA100 &amp; SA302 PDF downloads
              </p>
            </div>
          </div>
        </section>

        {/* 3-step simple flow */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-16">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
              No hassle · No jargon
            </p>
            <h2 className="display mt-2 text-3xl text-ink sm:text-4xl">
              Done in 3 simple steps before 31 January
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Add your income & expenses",
                body: "Enter your P60, self-employed turnover, dividends, or rental figures — or upload bank statements and let HydraTax total your allowable expenses automatically.",
              },
              {
                step: "02",
                title: "Review your instant SA302",
                body: "See your exact 2025–26 Income Tax, Class 4 National Insurance, and payments on account calculated using official GOV.UK rates before you file.",
              },
              {
                step: "03",
                title: "Submit directly to HMRC",
                body: "Send your SA100 straight to HMRC in one click, receive your confirmation receipt, and download clean SA100 & SA302 PDFs for your records or mortgage lender.",
              },
            ].map((card) => (
              <div
                key={card.step}
                className="panel flex flex-col justify-between p-6"
              >
                <div>
                  <span className="font-mono text-sm font-bold text-sea">
                    STEP {card.step}
                  </span>
                  <h3 className="display mt-2 text-2xl text-ink">
                    {card.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                    {card.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Who it's for */}
        <section className="border-y border-line bg-sand/30">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:py-16">
            <div className="max-w-2xl">
              <h2 className="display text-3xl text-ink sm:text-4xl">
                Built for every UK Self Assessment taxpayer
              </h2>
              <p className="mt-2 text-sm text-ink-soft sm:text-base">
                Whether it is your first return or your tenth, HydraTax covers
                the schedules you need without paying £300+ in accountancy fees.
              </p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  title: "Sole traders & freelancers",
                  detail: "SA103 short & full pages, £1,000 trading allowance, and bank-to-expense categorisation.",
                },
                {
                  title: "Company directors",
                  detail: "SA102 PAYE salary, company dividends, and £500 dividend allowance handled cleanly.",
                },
                {
                  title: "UK landlords",
                  detail: "SA105 UK property income, allowable costs, and 20% finance cost tax reduction.",
                },
                {
                  title: "Side-hustles & CIS",
                  detail: "Employment + self-employment combined, tax already deducted, and instant refund check.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-line bg-white p-5"
                >
                  <h3 className="font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-sm text-ink-soft">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Penalty avoidance */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-16">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
                Beat the 31 January 2027 deadline
              </p>
              <h2 className="display mt-2 text-3xl text-ink sm:text-4xl">
                Don’t hand HMRC a £100+ late filing penalty
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">
                HMRC charges an automatic £100 fine the minute the clock strikes
                midnight on 31 January 2027 — even if you owe zero tax. Filing
                early with HydraTax takes minutes and costs a fraction of a
                single fine.
              </p>
              <div className="mt-6">
                <Link
                  href="/create-account?next=%2Fclients%3Fdesk%3Dsa&plan=self-assessment%3A1%20SA%20return"
                  className="btn btn-primary px-5 py-3 text-sm font-semibold"
                >
                  Claim 50% off with NEWYEAR27 →
                </Link>
              </div>
            </div>

            <div className="panel overflow-hidden">
              <div className="border-b border-line bg-sand/50 px-5 py-3">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                  HMRC late Self Assessment penalties
                </p>
              </div>
              <ul className="divide-y divide-line">
                {PENALTY_TIERS.map((row) => (
                  <li
                    key={row.when}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-ink">{row.when}</p>
                      <p className="text-xs text-ink-soft">{row.note}</p>
                    </div>
                    <span className="font-mono font-bold text-ink">
                      {row.penalty}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* FAQs */}
        <section className="border-t border-line bg-sand/25">
          <div className="mx-auto max-w-4xl px-4 py-14 sm:py-16">
            <h2 className="display text-center text-3xl text-ink sm:text-4xl">
              Self Assessment questions answered
            </h2>
            <div className="mt-8 space-y-3">
              {SA_FAQS.map((faq) => (
                <details
                  key={faq.q}
                  className="panel group overflow-hidden bg-white"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-ink marker:content-none [&::-webkit-details-marker]:hidden">
                    <span>{faq.q}</span>
                    <span
                      className="text-lg text-ink-soft transition group-open:rotate-180"
                      aria-hidden
                    >
                      ▾
                    </span>
                  </summary>
                  <p className="border-t border-line px-5 py-4 text-sm leading-relaxed text-ink-soft">
                    {faq.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-sea text-white">
          <div className="mx-auto max-w-4xl px-4 py-14 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">
              New Year 2027 · Limited Time Until 31 January
            </p>
            <h2 className="display mt-2 text-3xl sm:text-4xl">
              Get your 2025–26 Self Assessment done today — 50% off
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-white/90 sm:text-base">
              Use code <strong className="font-mono">NEWYEAR27</strong> before
              midnight on 31 January 2027. File directly with HMRC in minutes
              and cross tax return off your list.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link
                href="/create-account?next=%2Fclients%3Fdesk%3Dsa&plan=self-assessment%3A1%20SA%20return"
                className="rounded-xl bg-white px-6 py-3.5 text-sm font-bold text-sea shadow-sm hover:bg-sand"
              >
                Start Self Assessment now →
              </Link>
              <Link
                href="/blog/self-assessment-deadline-31-january-2027-how-to-file-sa100-online"
                className="rounded-xl border border-white/30 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                Read the 2025–26 filing guide
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
