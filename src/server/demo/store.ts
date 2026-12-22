/**
 * Ephemeral in-memory practice for local development when DATABASE_URL is unset
 * and MEMORY_STORE=true. Starts empty — no sample clients.
 *
 * Admin views never expose PII from filing payloads — only operational metadata.
 */
export type MemoryClient = {
  id: string;
  practiceId: string;
  name: string;
  type: "sole_trader" | "limited_company" | "partnership";
  companyNumber: string | null;
  utr: string | null;
  vrn: string | null;
  /** ISO date YYYY-MM-DD */
  vatRegistrationDate?: string | null;
  nino: string | null;
  companyAuthCode: string | null;
  payeRef: string | null;
  accountsOfficeRef: string | null;
  address?: string | null;
  isEmployer: boolean;
  isVatRegistered: boolean;
  contactEmail?: string | null;
  contactPhone?: string | null;
  payrollPackPasswordEncrypted?: string | null;
  /** Companies House enrichment for limited companies */
  companiesHouse?: import("@/server/companies-house/enrich-client").ClientCompaniesHouseSnapshot | null;
  accountsComparatives?: import("@/lib/accounting-periods").PriorYearComparatives | null;
  deskProfile?: import("@/lib/desk-profile").DeskProfile | null;
  createdAt: string;
  updatedAt: string;
};

export type MemoryLedgerEntry = {
  id: string;
  clientId: string;
  type: "income" | "expense";
  description: string;
  amountPence: number;
  vatRateBps: number;
  vatPence: number;
  dated: string;
  category: string | null;
  createdBy: string;
  createdAt: string;
};

export type MemoryEmployee = {
  id: string;
  clientId: string;
  forename: string;
  surname: string;
  nino: string;
  /** HMRC FPS EmployeeDetails.Gender — required for live FPS */
  gender: "M" | "F" | null;
  /** ISO date — used to match SA person identity before pulling PAYE into SA */
  dateOfBirth: string | null;
  /** Home address — used with NINO + DOB to match SA person identity */
  address: string | null;
  taxCode: string;
  annualSalaryPence: number;
  startDate: string;
  payrollId: string;
  payFrequency: "M1" | "W1";
  niCategory: string;
  jobTitle: string | null;
  leaveDate: string | null;
  starterDeclaration: "A" | "B" | "C" | null;
  firstFpsSent: boolean;
  previousPayrollId: string | null;
  hoursPerWeek: number;
  hourlyRatePence: number;
  payBasis: "salary" | "hourly";
  pensionOptOut: boolean;
  sspQualifyingDays: number;
  taxBasis: "cumulative" | "week1Month1";
  studentLoanPlan: string | null;
  postgraduateLoan: boolean;
  isDirector: boolean;
  /** AN = annual (default); AL = alternative period method. */
  directorsNicMethod: "AN" | "AL";
  bankSortCode: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  /** Previous employer P45 totals for the named tax year (e.g. 25-26). */
  bfTaxYear: string | null;
  bfTaxablePence: number;
  bfTaxPence: number;
  bfEmployeeNiPence: number;
  active: boolean;
};

export type MemoryTimesheet = {
  id: string;
  clientId: string;
  periodStart: string;
  periodEnd: string;
  filename: string;
  rows: unknown;
  createdAt: string;
};

export type MemoryDocument = {
  id: string;
  clientId: string;
  practiceId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  blobUrl: string;
  category: string;
  uploadedBy: string;
  createdAt: string;
};

export type MemoryBankTx = {
  id: string;
  clientId: string;
  practiceId: string;
  dated: string;
  description: string;
  amountPence: number;
  category: string;
  confidence: string;
  source: string;
  createdAt: string;
};

export type MemoryEmailLog = {
  id: string;
  practiceId: string;
  clientId: string;
  sentBy: string | null;
  fromEmail: string;
  toEmail: string;
  subject: string;
  messagePreview: string | null;
  kind: string;
  documentCount: number;
  delivery: string;
  accountsDue: string | null;
  createdAt: string;
};

/** Operational record only — no director names, emails, or personal codes in admin exports */
export type MemoryChRequest = {
  id: string;
  practiceId: string;
  serviceId: string;
  companyNumber: string | null;
  /** Hashed / opaque account ref — not email */
  accountRef: string;
  paymentStatus: "unpaid" | "paid" | "refunded";
  subscriptionActive: boolean;
  planKey: string | null;
  status: "received" | "in_progress" | "submitted" | "completed" | "rejected";
  amountPence: number;
  createdAt: string;
  updatedAt: string;
  /** Filing payload kept for ops; stripped from admin list APIs */
  payload?: Record<string, unknown>;
};

export type MemorySubscription = {
  id: string;
  practiceId: string;
  planKey: string;
  status: "active" | "cancelled" | "canceling" | "past_due" | "trialing";
  stripeSessionId: string | null;
  trialEndsAt?: string | null;
  createdAt: string;
};

export type MemoryAccountProfile = {
  orgType: "company" | "sole_trader" | "partnership" | "practice";
  orgSearch: string;
  firstName: string;
  surname?: string;
  /** Not exposed on admin dashboards */
  createdAt: string;
};

export type MemoryTeamMember = {
  id: string;
  practiceId: string;
  email: string;
  name: string;
  role: "owner" | "admin" | "practitioner" | "readonly";
  /** Modules this member may use (one or more; `full` is exclusive). */
  moduleAccesses: import("@/lib/access").ModuleAccess[];
  active: boolean;
  createdAt: string;
};

export type MemoryInvoiceLine = {
  description: string;
  quantity: number;
  unitPricePence: number;
  vatRateBps: number;
  lineNetPence: number;
  lineVatPence: number;
};

export type MemoryInvoice = {
  id: string;
  practiceId: string;
  clientId: string;
  invoiceNumber: string;
  status: "draft" | "sent" | "due" | "paid" | "void";
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotalPence: number;
  vatPence: number;
  totalPence: number;
  notes: string | null;
  /** Customer PO / reference */
  reference: string | null;
  /** Bank details / how to pay */
  paymentInstructions: string | null;
  subject?: string | null;
  orderNumber?: string | null;
  paymentTerms?: string | null;
  salesperson?: string | null;
  arAccount?: string | null;
  discountPence?: number;
  discountPercentBps?: number | null;
  shippingPence?: number;
  adjustmentPence?: number;
  termsConditions?: string | null;
  enableOnlinePay?: boolean;
  recurringEnabled?: boolean;
  recurringInterval?: "weekly" | "monthly" | "quarterly" | "yearly" | null;
  payToken?: string | null;
  stripeCheckoutSessionId?: string | null;
  paidAt?: string | null;
  lines: MemoryInvoiceLine[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type MemoryStripeConnect = {
  accountId: string | null;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  connectedAt: string | null;
};

/** Practice-level reusable invoice line (description + amount + VAT). */
export type MemoryInvoiceLineTemplate = {
  id: string;
  practiceId: string;
  label: string | null;
  description: string;
  quantity: number;
  unitPricePence: number;
  vatRateBps: 0 | 500 | 2000;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/** Practice time entry against a client (fee WIP). */
export type MemoryTimeEntry = {
  id: string;
  practiceId: string;
  clientId: string;
  workDate: string;
  description: string;
  minutes: number;
  ratePencePerHour: number;
  amountPence: number;
  staffName: string | null;
  status: "wip" | "billed" | "written_off";
  invoiceId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type MemoryFeatureRequest = {
  id: string;
  title: string;
  body: string;
  authorName: string;
  authorEmail: string | null;
  authorUserId: string | null;
  status: "open" | "planned" | "shipping" | "shipped";
  voteCount: number;
  createdAt: string;
  updatedAt: string;
};

export type MemoryFeatureVote = {
  id: string;
  requestId: string;
  voterKey: string;
  createdAt: string;
};

export type MemoryGatewayCredential = {
  userId: string;
  practiceId: string;
  clientId: string;
  senderIdEncrypted: string;
  passwordEncrypted: string | null;
  updatedAt: string;
};

export type MemoryPracticeTask = import("@/lib/practice-tasks").PracticeTask;
export type MemoryPracticeTaskComment =
  import("@/lib/practice-tasks").PracticeTaskComment;

type MemoryStore = {
  practice: {
    id: string;
    clerkOrgId: string;
    name: string;
    /** Dedicated Tasks inbox local-part (hydratax.tasks.… ) */
    taskInboxKey?: string | null;
  };
  accountProfile: MemoryAccountProfile | null;
  clients: MemoryClient[];
  ledger: MemoryLedgerEntry[];
  vatReturns: Array<Record<string, unknown>>;
  saSubmissions: Array<Record<string, unknown>>;
  ct600Returns: Array<Record<string, unknown>>;
  employees: MemoryEmployee[];
  payRuns: Array<Record<string, unknown>>;
  payrollTimesheets: MemoryTimesheet[];
  documents: MemoryDocument[];
  bankTransactions: MemoryBankTx[];
  /** Practice-level custom / provisional bank heads (demo memory). */
  customBankCategories: Array<{
    id: string;
    practiceId: string;
    label: string;
  }>;
  emailLogs: MemoryEmailLog[];
  chRequests: MemoryChRequest[];
  gatewayCredentials: MemoryGatewayCredential[];
  subscriptions: MemorySubscription[];
  trialBalances: import("@/server/trial-balance/map").TrialBalance[];
  teamMembers: MemoryTeamMember[];
  invoices: MemoryInvoice[];
  invoiceLineTemplates: MemoryInvoiceLineTemplate[];
  timeEntries: MemoryTimeEntry[];
  featureRequests: MemoryFeatureRequest[];
  featureVotes: MemoryFeatureVote[];
  csFilings: import("@/server/companies-house/filing/types").CsFilingRecord[];
  in01Filings: import("@/server/companies-house/filing/types").In01FilingRecord[];
  /** Local demo: act as this team member id (null = practice owner) */
  actingMemberId: string | null;
  hmrcConnections: Array<{
    clientId: string;
    connected: boolean;
    hmrcEnv: string;
    scopes: string;
  }>;
  auditEvents: Array<Record<string, unknown>>;
  /** Practice letterhead keyed by practice id */
  letterheads: Record<
    string,
    import("@/lib/desk-profile").PracticeLetterhead
  >;
  /** Stripe Connect status keyed by practice id */
  stripeConnect: Record<string, MemoryStripeConnect>;
  /** Next invoice sequence keyed by practice id */
  invoiceNumberNext: Record<string, number>;
  invoiceNumberPrefix: Record<string, string>;
  practiceTasks: MemoryPracticeTask[];
  practiceTaskComments: MemoryPracticeTaskComment[];
};

function seedFeatureRequests(): MemoryFeatureRequest[] {
  const now = new Date().toISOString();
  return [
    {
      id: "fr-seed-bulk-ch",
      title: "Bulk Companies House filing for a client list",
      body: "Select multiple limited companies and queue confirmation statements in one pass — with per-company auth codes.",
      authorName: "Practice partner",
      authorEmail: null,
      authorUserId: null,
      status: "planned",
      voteCount: 24,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "fr-seed-deadline-board",
      title: "Firm-wide deadline board across all rails",
      body: "One calendar for VAT, CT600, SA, PAYE and Companies House due dates, filterable by staff member.",
      authorName: "Office manager",
      authorEmail: null,
      authorUserId: null,
      status: "open",
      voteCount: 41,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "fr-seed-client-portal",
      title: "Client portal for document upload & e-sign",
      body: "Let clients drop bank CSV and approve drafts without emailing attachments around.",
      authorName: "Senior accountant",
      authorEmail: null,
      authorUserId: null,
      status: "open",
      voteCount: 33,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function emptyStore(): MemoryStore {
  return {
    practice: {
      id: "11111111-1111-1111-1111-111111111111",
      clerkOrgId: "org_local_practice",
      name: "Your practice",
    },
    accountProfile: null,
    clients: [],
    ledger: [],
    vatReturns: [],
    saSubmissions: [],
    ct600Returns: [],
    employees: [],
    payRuns: [],
    payrollTimesheets: [],
    documents: [],
    bankTransactions: [],
    customBankCategories: [],
    emailLogs: [],
    chRequests: [],
    gatewayCredentials: [],
    subscriptions: [],
    trialBalances: [],
    teamMembers: [],
    invoices: [],
    invoiceLineTemplates: [],
    timeEntries: [],
    featureRequests: seedFeatureRequests(),
    featureVotes: [],
    csFilings: [],
    in01Filings: [],
    actingMemberId: null,
    hmrcConnections: [],
    auditEvents: [],
    letterheads: {},
    stripeConnect: {},
    invoiceNumberNext: {},
    invoiceNumberPrefix: {},
    practiceTasks: [],
    practiceTaskComments: [],
  };
}

const globalForStore = globalThis as unknown as {
  __hydrataxMemory?: MemoryStore;
};

export const memoryStore: MemoryStore =
  globalForStore.__hydrataxMemory ??
  (globalForStore.__hydrataxMemory = emptyStore());

/** @deprecated Use memoryStore */
export const demoStore = memoryStore;
export type DemoClient = MemoryClient;
export type DemoLedgerEntry = MemoryLedgerEntry;
export type DemoEmployee = MemoryEmployee;
