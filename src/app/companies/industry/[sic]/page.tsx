import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { IndustryLocationFilter } from "@/components/companies-house/industry-location-filter";
import {
  industryHubPath,
  resolveLocationFilter,
  shortSicLabel,
  sicLabel,
  SEO_INDUSTRY_HUBS,
} from "@/lib/company-directory";
import { siteUrl } from "@/lib/site";
import { isCompaniesHouseApiConfigured } from "@/server/companies-house/api";
import { isDirectoryDbAvailable } from "@/server/companies-house/directory-db";
import { listCompaniesForHub } from "@/server/companies-house/similar-companies";

export const revalidate = 86_400;

export async function generateStaticParams() {
  return SEO_INDUSTRY_HUBS.map((h) => ({ sic: h.sic }));
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ sic: string }>;
  searchParams: Promise<{ location?: string }>;
}): Promise<Metadata> {
  const { sic: raw } = await params;
  const query = await searchParams;
  const sic = raw.replace(/\D/g, "").slice(0, 5);
  if (!sic) return { title: "Industry companies — HydraTax" };
  const label = shortSicLabel(sic);
  const place = resolveLocationFilter(query.location);
  const title = place
    ? `${label} companies in ${place} (SIC ${sic})`
    : `${label} companies UK (SIC ${sic})`;
  const description = place
    ? `Browse active UK ${label.toLowerCase()} companies in ${place} (SIC ${sic}). See Companies House due dates and file with HydraTax.`
    : `Browse active UK ${label.toLowerCase()} companies (SIC ${sic}). See Companies House due dates and file confirmation statements, accounts or CT600 with HydraTax.`;
  const canonical = place
    ? `${siteUrl()}${industryHubPath(sic)}?location=${encodeURIComponent(place.toLowerCase())}`
    : `${siteUrl()}${industryHubPath(sic)}`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
    },
  };
}

export default async function IndustryHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ sic: string }>;
  searchParams: Promise<{ location?: string }>;
}) {
  const { sic: raw } = await params;
  const query = await searchParams;
  const sic = raw.replace(/\D/g, "").slice(0, 5);
  if (
    sic.length < 4 ||
    (!isCompaniesHouseApiConfigured() && !isDirectoryDbAvailable())
  ) {
    notFound();
  }

  const place = resolveLocationFilter(query.location);
  const label = shortSicLabel(sic);
  const fullLabel = sicLabel(sic);
  const companies = await listCompaniesForHub({
    sicCode: sic,
    location: place ?? undefined,
    size: 24,
  });

  return (
    <div className="min-h-screen company-profile">
      <SiteHeader />
      <main>
        <header className="company-profile-hero relative overflow-hidden border-b border-line/70">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.32]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(15,118,110,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(15,118,110,0.055) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
              maskImage:
                "radial-gradient(ellipse 80% 70% at 50% 0%, black, transparent)",
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 70% 55% at 50% 25%, rgba(15,118,110,0.14), transparent 58%), linear-gradient(165deg, #f4fbfa 0%, #f7f9fa 45%, #eef7f6 100%)",
            }}
          />

          <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-8 md:px-6 md:pb-12 md:pt-10">
            <nav className="text-sm text-ink-soft">
              <Link href="/" className="font-semibold text-sea hover:underline">
                Home
              </Link>
              <span className="mx-2 text-line">/</span>
              <Link
                href="/companies"
                className="font-semibold text-sea hover:underline"
              >
                Companies
              </Link>
              <span className="mx-2 text-line">/</span>
              <span className="text-ink">{label}</span>
              {place ? (
                <>
                  <span className="mx-2 text-line">/</span>
                  <span className="text-ink">{place}</span>
                </>
              ) : null}
            </nav>

            <div className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="company-profile-hero-copy max-w-3xl">
                <p className="gloss-badge inline-flex rounded-lg bg-sea/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-sea">
                  SIC {sic} · Companies House
                </p>
                <h1 className="display mt-4 text-[clamp(2rem,4.6vw,3.4rem)] leading-[1.08] tracking-tight text-ink">
                  {place ? `${label} in ${place}` : `${label} companies`}
                </h1>
                <p className="mt-4 max-w-2xl text-base text-ink-soft">
                  Active Companies House companies under SIC {sic}
                  {fullLabel !== label ? ` (${fullLabel})` : ""}
                  {place ? ` with a registered office in ${place}` : ""}. Open a
                  company to see accounts and confirmation statement dates, then
                  file online.
                </p>
              </div>
              <IndustryLocationFilter
                sic={sic}
                selected={place ? place.toLowerCase() : null}
              />
            </div>
          </div>
        </header>

        <section className="border-b border-line/70 bg-gradient-to-b from-white to-[#f7fbfa]">
          <div className="mx-auto max-w-6xl px-4 py-10 md:px-6 md:py-12">
            {companies.length === 0 ? (
              <p className="text-sm text-ink-soft">
                No companies returned
                {place ? ` for ${label} in ${place}` : " for this SIC"} right
                now. Try another city or the{" "}
                <Link href="/companies" className="font-semibold text-sea">
                  company search
                </Link>
                .
              </p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {companies.map((c, i) => (
                  <li key={c.companyNumber}>
                    <Link
                      href={c.href}
                      className="company-deadline-tile gloss-card group relative block overflow-hidden rounded-2xl border border-line/80 bg-white/90 p-5 transition duration-300 hover:-translate-y-1.5 hover:border-sea/40 hover:shadow-[0_22px_44px_-22px_rgba(15,118,110,0.4)]"
                      style={{ animationDelay: `${0.04 + i * 0.02}s` }}
                    >
                      <div className="gloss-shine" aria-hidden />
                      <p className="relative text-[11px] font-bold uppercase tracking-[0.16em] text-ink-soft">
                        {c.companyNumber}
                      </p>
                      <p className="display relative mt-3 text-xl text-ink transition group-hover:text-sea-deep sm:text-2xl">
                        {c.title}
                      </p>
                      {c.addressSnippet ? (
                        <p className="relative mt-2 text-sm text-ink-soft line-clamp-2">
                          {c.addressSnippet}
                        </p>
                      ) : null}
                      <span className="relative mt-4 inline-flex items-center gap-1 text-sm font-bold text-sea transition group-hover:gap-2">
                        Open profile
                        <span aria-hidden>→</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
