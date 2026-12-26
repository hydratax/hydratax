/**
 * Sub-processors and recipients — derived from what the codebase actually
 * integrates with (Supabase, Netlify, Stripe, Apple, Resend, Cloudflare R2/D1,
 * Twilio, Meta WhatsApp Cloud API, Neon, Clerk, Google sign-in, Companies
 * House, HMRC).
 */

export type SubProcessor = {
  name: string;
  /** Purpose in the product. */
  role: string;
  data: string;
  /** Where processing happens — owner must confirm regions. */
  location: string;
  /** Transfer safeguard where processing is outside the UK. */
  transfer: string;
  /** active = always used; optional = only when the integration is configured. */
  status: "active" | "optional";
  /** Vendor's own role. */
  vendorRole: "processor" | "independent_controller";
};

const TRANSFER =
  "UK adequacy regulations, the UK Extension to the EU–US Data Privacy Framework where the recipient is certified, or the UK IDTA / UK Addendum, with a transfer risk assessment.";

export const SUBPROCESSORS: SubProcessor[] = [
  {
    name: "Supabase, Inc.",
    role: "Authentication, Postgres database, file storage",
    data: "Account, practice and client records; authentication data",
    location: "Supabase cloud hosting. Contact us for the current project region.",
    transfer: TRANSFER,
    status: "active",
    vendorRole: "processor",
  },
  {
    name: "Netlify, Inc.",
    role: "Application hosting, serverless functions, edge delivery",
    data: "All data in transit; request metadata and logs",
    location: "US-headquartered, with a global edge network and cloud functions.",
    transfer: TRANSFER,
    status: "active",
    vendorRole: "processor",
  },
  {
    name: "Cloudflare, Inc. (R2 object storage, D1 database)",
    role: "Uploaded document storage and heavy desk tables (payroll, ledger, VAT, bank)",
    data: "Client documents; payroll, ledger, VAT and bank-transaction rows",
    location: "Cloudflare global network.",
    transfer: TRANSFER,
    status: "active",
    vendorRole: "processor",
  },
  {
    name: "Stripe (Stripe Payments UK Ltd / Stripe, Inc.)",
    role: "Subscription billing and card payments",
    data: "Billing name/email, plan, payment-method tokens (we never see full card numbers)",
    location: "UK / EEA / US",
    transfer: TRANSFER,
    status: "active",
    vendorRole: "independent_controller",
  },
  {
    name: "Apple Inc.",
    role: "App Store in-app purchases and subscription billing in the iOS app",
    data: "Apple Account purchase records, product, and transaction identifiers. We do not receive full payment card numbers.",
    location: "US / global",
    transfer: TRANSFER,
    status: "active",
    vendorRole: "independent_controller",
  },
  {
    name: "Resend, Inc.",
    role: "Transactional email (receipts, reminders, 2FA codes, client emails)",
    data: "Recipient email address, message content",
    location: "US / EU",
    transfer: TRANSFER,
    status: "active",
    vendorRole: "processor",
  },
  {
    name: "Twilio Inc.",
    role: "SMS one-time codes for two-factor authentication",
    data: "Mobile number and the one-time code message",
    location: "US / global",
    transfer: TRANSFER,
    status: "optional",
    vendorRole: "processor",
  },
  {
    name: "Meta Platforms Ireland Ltd (WhatsApp Business Cloud API)",
    role: "Client document bot over WhatsApp",
    data: "Client phone number and the messages exchanged with the bot",
    location: "Ireland / US",
    transfer: TRANSFER,
    status: "optional",
    vendorRole: "processor",
  },
  {
    name: "Neon, Inc.",
    role: "Serverless Postgres (fallback/auxiliary database)",
    data: "Same categories as Supabase where enabled",
    location: "Used only if enabled. Contact us for the current region.",
    transfer: TRANSFER,
    status: "optional",
    vendorRole: "processor",
  },
  {
    name: "Clerk, Inc.",
    role: "Legacy authentication provider (only if configured instead of Supabase Auth)",
    data: "Account identity and session data",
    location: "US",
    transfer: TRANSFER,
    status: "optional",
    vendorRole: "processor",
  },
  {
    name: "Google LLC / Google Ireland Ltd",
    role: "Optional 'Continue with Google' sign-in (via Supabase Auth)",
    data: "Google account id, name and email if you choose Google sign-in",
    location: "US / EEA / UK",
    transfer: "Google acts as its own controller for the sign-in; see Google's privacy policy.",
    status: "optional",
    vendorRole: "independent_controller",
  },
];

/** Statutory recipients — receive data only when the practice instructs a filing. */
export const STATUTORY_RECIPIENTS = [
  {
    name: "HM Revenue & Customs (HMRC)",
    role: "Receives VAT, Corporation Tax, Self Assessment and PAYE submissions on your instruction.",
    note: "Independent controller / public authority.",
  },
  {
    name: "Companies House",
    role: "Receives confirmation statements and accounts; we also read the public register.",
    note: "Independent controller / public authority.",
  },
] as const;
