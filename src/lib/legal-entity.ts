/**
 * Single source of truth for the legal-entity facts shown on the Privacy
 * Notice, DPA, cookie notice and security pages.
 *
 * OWNER ACTION: replace every value that starts with "[TODO" below. Do NOT
 * invent values — public pages render these strings verbatim, and
 * `pendingLegalEntityTodos()` is asserted in tests so TODOs stay visible
 * until they are completed.
 *
 * Values that already exist elsewhere (`src/lib/legal.ts`) are re-used so the
 * two files cannot drift.
 */

import { LEGAL_COMPANY, LEGAL_CONTACT_EMAIL } from "@/lib/legal";

/** Marker prefix used for unfilled owner facts. */
export const TODO_PREFIX = "[TODO";

export function todo(what: string): string {
  return `${TODO_PREFIX}: ${what}]`;
}

export function isTodoValue(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(TODO_PREFIX);
}

export const LEGAL_ENTITY = {
  /** Controller for account / website data (UK GDPR Art 4(7)). */
  legalName: LEGAL_COMPANY.legalName,
  tradingName: LEGAL_COMPANY.tradingName,
  /** From legal.ts — owner: confirm it matches Companies House. */
  companyNumber: LEGAL_COMPANY.companyNumber,
  companiesHouseUrl: LEGAL_COMPANY.companiesHouseUrl,
  /** Companies House, company 14633422, checked 26 December 2026. */
  registeredOffice: "34 Fanshawe Avenue, Barking, England, IG11 8RG",
  /** ICO register of fee payers, Hydra Consultancy Services Ltd. */
  icoRegistrationNumber: "ZB604585",
  /** General privacy / data-rights contact (existing public inbox). */
  privacyEmail: LEGAL_CONTACT_EMAIL,
  /** Security incidents and breach reports from customers. */
  securityEmail: LEGAL_CONTACT_EMAIL,
  securityEmailNote: "",
  /** ICO register entry ZB604585 does not publish a Data Protection Officer. */
  dpoStatus: "Not appointed",
  dpoName: "",
  dpoEmail: LEGAL_CONTACT_EMAIL,
  postalAddressForRequests: "34 Fanshawe Avenue, Barking, England, IG11 8RG",
  /** Customer breach notice target (DPA §9). */
  processorBreachNoticeHours: 48,
  /**
   * Named processors. Exact project regions are confirmed on request;
   * do not publish a city that has not been checked against the vendor console.
   */
  hostingRegion:
    "Supabase for account and practice records, Netlify for the application, and Cloudflare for uploaded documents and desk tables",
  icoComplaintUrl: "https://ico.org.uk/make-a-complaint/",
  icoPhone: "0303 123 1113",
} as const;

/** All placeholder fields still unfilled — surfaced by tests and reports. */
export function pendingLegalEntityTodos(): string[] {
  return Object.entries(LEGAL_ENTITY)
    .filter(([, v]) => typeof v === "string" && isTodoValue(v))
    .map(([k]) => k);
}
