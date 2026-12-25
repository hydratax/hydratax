import { safeJsonLd } from "@/lib/json-ld";
import Link from "next/link";
import { LandingHeader } from "@/components/landing/landing-header";
import { DynamicHero } from "@/components/landing/dynamic-hero";
import { ServiceCards } from "@/components/landing/service-cards";
import { ProductCanvases } from "@/components/landing/product-canvases";
import { EcosystemCanvas } from "@/components/landing/ecosystem-canvas";
import { SecurityShowcase } from "@/components/landing/security-showcase";
import { HowItWorks } from "@/components/landing/how-it-works";
import { FeaturesAndDifference } from "@/components/landing/features-and-difference";
import { ReviewsCarousel } from "@/components/landing/reviews-carousel";
import { FeatureRoadmapTeaser } from "@/components/landing/feature-roadmap-teaser";
import { SiteFooter } from "@/components/site-footer";
import {
  accountantReviewsJsonLd,
  organizationJsonLd,
  serviceJsonLd,
  webSiteJsonLd,
} from "@/lib/seo";
import { ACCOUNTANT_REVIEWS } from "@/lib/accountant-reviews";
import { BLOG_POSTS } from "@/lib/blog";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title:
    "HydraTax | File UK Self Assessment (SA100) Online Before 31 Jan 2027 | 50% Off",
  description:
    "Submit your 2025–26 UK Self Assessment tax return yourself in minutes without an accountant, with instant SA302 calculation, direct HMRC filing, and 50% New Year 2027 discount with code NEWYEAR27 until 31 January 2027. Also built for UK accountants (CT600, MTD VAT, PAYE & Companies House).",
  keywords: [
    "Self Assessment tax return UK",
    "file Self Assessment online",
    "Self Assessment deadline 31 January 2027",
    "SA100 online filing",
    "Self Assessment software UK",
    "submit tax return without accountant",
    "SA302 tax calculation",
    "avoid HMRC £100 late filing penalty",
    "HydraTax",
    "UK accounting software",
    "CT600 software",
    "MTD VAT software",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title:
      "HydraTax | File UK Self Assessment Online (50% Off Until 31 Jan 2027)",
    description:
      "File your 2025–26 Self Assessment (SA100) directly with HMRC in minutes. Use code NEWYEAR27 for 50% off until 31 January 2027.",
    url: "/",
    type: "website",
    images: [
      {
        url: "/brand/og.png",
        width: 1200,
        height: 630,
        alt: "HydraTax",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/brand/og.png"],
  },
};

export default async function HomePage() {
  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(organizationJsonLd()),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(webSiteJsonLd()),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(serviceJsonLd()),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(accountantReviewsJsonLd(ACCOUNTANT_REVIEWS)),
        }}
      />

      <LandingHeader />
      <DynamicHero />

      <ProductCanvases />
      <ServiceCards />
      <EcosystemCanvas />
      <HowItWorks />
      <SecurityShowcase />
      <FeaturesAndDifference />
      <ReviewsCarousel />
      <FeatureRoadmapTeaser />

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 md:px-6">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
            Guides
          </p>
          <h2 className="display mt-2 text-3xl text-ink md:text-4xl">
            Accounting and tax, without the jargon
          </h2>
          <p className="mt-3 max-w-2xl text-ink-soft">
            New to CT600, Making Tax Digital or confirmation statements? Start
            here, then file from the same desk.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BLOG_POSTS.slice(0, 3).map((post) => (
              <li key={post.slug}>
                <Link
                  href={`/blog/${post.slug}`}
                  className="panel block h-full p-5 hover:border-sea"
                >
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-sea">
                    {post.category}
                  </p>
                  <h3 className="display mt-2 text-xl text-ink">{post.title}</h3>
                  <p className="mt-2 line-clamp-3 text-sm text-ink-soft">
                    {post.description}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href="/blog"
            className="mt-6 inline-block text-sm font-semibold text-sea hover:underline"
          >
            All guides →
          </Link>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 md:px-6">
          <h2 className="display text-3xl text-ink md:text-4xl">
            Built for who you are
          </h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <article className="gloss-card panel p-6">
              <h3 className="display text-2xl text-ink">Accountants & practices</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                Multi-client deadlines, staff-safe guided submit, and every HMRC
                filing on one desk: CT600, VAT, SA, PAYE, plus Companies House.
              </p>
              <Link
                href="/pricing#practice"
                className="mt-4 inline-block text-sm font-semibold text-sea hover:underline"
              >
                See Practice plans →
              </Link>
            </article>
            <article className="gloss-card panel p-6">
              <h3 className="display text-2xl text-ink">Directors & sole traders</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                File your own confirmation statement, accounts, VAT return or
                Self Assessment without juggling government portals.
              </p>
            </article>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
