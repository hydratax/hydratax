import { notFound, permanentRedirect } from "next/navigation";
import { companyProfilePath } from "@/lib/company-slug";
import {
  getCompanyProfile,
  isCompaniesHouseApiConfigured,
} from "@/server/companies-house/api";

export const revalidate = 86_400;

/**
 * Legacy hub URL — permanently redirect to the public SEO profile.
 * Avoids a second heavy SSR surface (profile + officers + PSCs + session).
 */
export default async function CompanyHubPage({
  params,
}: {
  params: Promise<{ companyNumber: string }>;
}) {
  const { companyNumber: raw } = await params;
  const companyNumber = decodeURIComponent(raw).trim().toUpperCase();
  if (!/^[A-Z0-9]{6,8}$/.test(companyNumber)) notFound();
  if (!isCompaniesHouseApiConfigured()) notFound();

  let profile: Awaited<ReturnType<typeof getCompanyProfile>>;
  try {
    profile = await getCompanyProfile(companyNumber, 86_400);
  } catch {
    notFound();
  }

  permanentRedirect(
    companyProfilePath(profile.company_name, profile.company_number),
  );
}
