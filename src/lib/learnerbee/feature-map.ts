/**
 * HydraTax Feature Memory Map — single source of truth for every module and
 * feature on the website, powering both the visual Feature Mind Map (/features)
 * and the in-app Help Desk bubble (LearnerbeeCoachBubble).
 *
 * Keep copy desk-safe (practitioner language, no API/OAuth jargon).
 */

export type FeatureNode = {
  id: string;
  title: string;
  summary: string;
  details: string;
  howToUse: string[];
  href?: string;
  ctaLabel?: string;
  keywords: string[];
};

export type FeatureModule = {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  href: string;
  accent: string;
  features: FeatureNode[];
};

export const FEATURE_MODULES: FeatureModule[] = [
  {
    id: "dashboard",
    name: "Dashboard & Navigation",
    shortName: "Dashboard",
    tagline: "Role-aware practice overview, deadlines, and quick links.",
    href: "/dashboard",
    accent: "bg-teal-50 text-teal-800 border-teal-200",
    features: [
      {
        id: "module-filtered-dashboard",
        title: "Role-filtered dashboard & menu",
        summary: "Shows only the modules and stats each team member is granted.",
        details:
          "Staff with restricted access (e.g. Payroll only or VAT only) see only their permitted desks and counts. Admin-only members land directly on Tasks.",
        howToUse: [
          "Sign in to open the Dashboard.",
          "Your top menu and service cards automatically match your granted modules.",
        ],
        href: "/dashboard",
        ctaLabel: "Open Dashboard",
        keywords: ["dashboard", "home", "menu", "permissions", "role", "access"],
      },
      {
        id: "unread-badges",
        title: "Live unread task & chat badges",
        summary: "Green counters on Tasks and the floating Team Chat button.",
        details:
          "Highlights new task assignments, task comments, and unread direct or channel messages so nothing is missed.",
        howToUse: [
          "Check the green counter next to Tasks in the header or on the Team Chat button at the bottom-right.",
        ],
        href: "/tasks",
        ctaLabel: "Open Tasks",
        keywords: ["badge", "unread", "notifications", "alerts", "counter"],
      },
    ],
  },
  {
    id: "clients",
    name: "Clients & Practice CRM",
    shortName: "Clients",
    tagline: "Company & person records, onboarding, AML, engagement, and portals.",
    href: "/clients",
    accent: "bg-sky-50 text-sky-800 border-sky-200",
    features: [
      {
        id: "client-list-desks",
        title: "Client directory & desk filters",
        summary: "Switch between All, VAT, PAYE, Corporation Tax, and Self Assessment views.",
        details:
          "Each desk shows cards tailored to that service. Click anywhere on a card to open the client directly into that desk.",
        howToUse: [
          "Open Clients from the top menu.",
          "Use the desk tabs or search bar to filter by company name, number, or person.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["clients", "directory", "search", "filter", "list", "cards"],
      },
      {
        id: "add-import-clients",
        title: "Add client & Companies House lookup",
        summary: "Create a company or person, or bulk-import from CSV.",
        details:
          "Pulls registered office, officers, SIC codes, and accounting reference dates from Companies House automatically.",
        howToUse: [
          "Click Add client on the Clients page to create a single company or person.",
          "Use Import clients to upload a CSV list in bulk.",
        ],
        href: "/clients/new",
        ctaLabel: "Add client",
        keywords: ["add", "new", "import", "csv", "companies house", "lookup", "onboarding"],
      },
      {
        id: "client-custom-status",
        title: "Client status tracking",
        summary: "Track active, onboarding, awaiting records, or lost clients.",
        details:
          "Update a client’s status directly from their card or profile to keep your active workload clean.",
        howToUse: [
          "Use the status dropdown on any client card or inside the client overview.",
        ],
        href: "/clients",
        ctaLabel: "View Clients",
        keywords: ["status", "lost client", "active", "workflow", "stage"],
      },
      {
        id: "aml-kyc",
        title: "AML & KYC checks",
        summary: "Record identity verification, risk rating, and compliance notes.",
        details:
          "Dedicated AML tab per client to log ID documents, risk level, and review dates.",
        howToUse: [
          "Open a client and select AML from their client tabs.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["aml", "kyc", "anti money laundering", "identity", "risk", "compliance"],
      },
      {
        id: "engagement-letters",
        title: "Engagement letters",
        summary: "Generate and track client engagement letters.",
        details:
          "Keep scope of work, fee terms, and signed engagement records attached to the client.",
        howToUse: [
          "Open a client and go to Engagement.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["engagement", "letter", "loe", "contract", "terms"],
      },
      {
        id: "client-portal-forms",
        title: "Client portal & shareable forms",
        summary: "Send secure portal links and data-capture forms to clients.",
        details:
          "Clients can upload records, complete questionnaires, and view shared documents without needing a practice account.",
        howToUse: [
          "Open a client and choose Portal or Forms to generate a secure link.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["portal", "forms", "upload", "questionnaire", "share link", "documents"],
      },
      {
        id: "bulk-email-comms",
        title: "Bulk email & client communications",
        summary: "Send branded emails to multiple clients and log communication history.",
        details:
          "Filter clients and send reminders (e.g. VAT or SA deadlines) with HydraTax branded templates, and view per-client email logs.",
        howToUse: [
          "Go to Clients → Bulk email to message multiple clients at once.",
          "Open any client → Communications to see their history.",
        ],
        href: "/clients/bulk-email",
        ctaLabel: "Open Bulk Email",
        keywords: ["email", "bulk email", "communications", "reminders", "broadcast"],
      },
      {
        id: "time-fees",
        title: "Time & fees",
        summary: "Log billable time and fixed fees per client.",
        details:
          "Track work performed against agreed fees on each client’s Time & fees tab.",
        howToUse: [
          "Open a client and select Time & fees.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["time", "fees", "billing", "wip", "hours", "chargeable"],
      },
    ],
  },
  {
    id: "ct-accounts",
    name: "Corporation Tax & Accounts",
    shortName: "CT & Accounts",
    tagline: "CT600, FRS 105 / FRS 102 1A year-end accounts, iXBRL, and Companies House.",
    href: "/filings/corporation-tax",
    accent: "bg-indigo-50 text-indigo-800 border-indigo-200",
    features: [
      {
        id: "ct600-desk",
        title: "Corporation Tax (CT600) & marginal relief",
        summary: "Auto-calculates 19% small profits, 25% main rate, and 3/200 marginal relief.",
        details:
          "Handles standard and first-year split accounting periods. Computes the CT charge automatically with an editable override.",
        howToUse: [
          "Open Corporation Tax from the top menu and pick a company.",
          "Choose the accounting period, review the P&L and CT computation, then prepare the CT600.",
        ],
        href: "/filings/corporation-tax",
        ctaLabel: "Open Corporation Tax",
        keywords: ["ct600", "corporation tax", "marginal relief", "19%", "25%", "split period", "hmrc"],
      },
      {
        id: "year-end-accounts",
        title: "Year-end accounts (FRS 105 / FRS 102 1A)",
        summary: "UK statutory P&L and Balance Sheet with double-entry checks.",
        details:
          "Follows Companies Act 2006 micro-entity and small-company formats. Net assets = Capital and reserves; unpaid CT sits inside Creditors within one year.",
        howToUse: [
          "Open a company → Year-end (or Corporation Tax → Year-end accounts).",
          "Enter or pull figures from Books/Bank, review P&L and Balance Sheet, and save.",
        ],
        href: "/filings/annual-accounts",
        ctaLabel: "Open Annual Accounts",
        keywords: ["year end", "accounts", "frs 105", "frs 102", "balance sheet", "p&l", "profit and loss", "ixbrl"],
      },
      {
        id: "accounts-pack",
        title: "Accounts Pack PDF & Companies House filing",
        summary: "Generate client-ready accounts packs and file iXBRL to Companies House.",
        details:
          "Produces director-ready statutory accounts PDFs and micro-entity iXBRL bundles for Companies House.",
        howToUse: [
          "Open a company → Accounts pack to preview, download, or email to the client.",
        ],
        href: "/filings/annual-accounts",
        ctaLabel: "Open Annual Accounts",
        keywords: ["accounts pack", "pdf", "companies house", "ixbrl", "statutory"],
      },
      {
        id: "confirmation-statement-cosec",
        title: "Confirmation Statement & Company Secretarial",
        summary: "Track CS01 due dates, officers, shareholders, and PSC registers.",
        details:
          "Keep statutory registers, share capital, and confirmation statement deadlines in one place.",
        howToUse: [
          "Open Filings → Confirmation Statement or Company Secretarial.",
        ],
        href: "/company-secretarial",
        ctaLabel: "Open Company Secretarial",
        keywords: ["confirmation statement", "cs01", "company secretarial", "cosec", "psc", "directors", "shareholders"],
      },
    ],
  },
  {
    id: "vat",
    name: "VAT (Making Tax Digital)",
    shortName: "VAT",
    tagline: "9-box VAT returns, transaction allocation, and direct HMRC MTD filing.",
    href: "/clients?desk=vat",
    accent: "bg-emerald-50 text-emerald-800 border-emerald-200",
    features: [
      {
        id: "vat-9-boxes",
        title: "9-box VAT return & auto totals",
        summary: "Boxes 1–9 with automatic Box 3 and Box 5 calculations.",
        details:
          "Open any VAT quarter to review or edit the nine boxes, email a draft to the client, and submit directly to HMRC.",
        howToUse: [
          "Open VAT from the top menu and click a company card.",
          "Select the open quarter under VAT periods.",
        ],
        href: "/clients?desk=vat",
        ctaLabel: "Open VAT",
        keywords: ["vat", "mtd", "9 boxes", "quarter", "return", "submit", "hmrc"],
      },
      {
        id: "vat-transaction-breakdown",
        title: "Transaction breakdown & VAT box allocation",
        summary: "Map bank/ledger heads directly to VAT boxes and auto-fill the return.",
        details:
          "Assign each income or expense head to Box 1 & 6, Box 4 & 7, Exempt, or Outside Scope, then click Fill boxes from transactions.",
        howToUse: [
          "Inside a client’s VAT desk, scroll to Transaction breakdown.",
          "Set the VAT box dropdown on each head, then press Fill boxes from transactions.",
        ],
        href: "/clients?desk=vat",
        ctaLabel: "Open VAT",
        keywords: ["transaction breakdown", "allocate", "vat box", "fill boxes", "heads", "exempt"],
      },
      {
        id: "vat-live-balance",
        title: "Live HMRC VAT balance & liabilities",
        summary: "Check live VAT balance, overdue amounts, liabilities, and payments.",
        details:
          "Use the HMRC authorisation button at the top of the client’s VAT page to view live balance and payment history once authorised.",
        howToUse: [
          "Open a client’s VAT page and click the Authorised / Get authorised button at the top.",
        ],
        href: "/clients?desk=vat",
        ctaLabel: "Open VAT",
        keywords: ["balance", "liabilities", "payments", "overdue", "hmrc", "authorised"],
      },
    ],
  },
  {
    id: "paye",
    name: "Payroll (PAYE & RTI)",
    shortName: "PAYE",
    tagline: "UK payroll runs, statutory deductions, payslips, P60/P45/P32, and RTI.",
    href: "/clients?desk=payroll",
    accent: "bg-amber-50 text-amber-800 border-amber-200",
    features: [
      {
        id: "payroll-runs",
        title: "Run payroll & pay periods",
        summary: "Calculate PAYE tax, employee/employer NI, student loans, and AE pensions.",
        details:
          "Supports weekly, fortnightly, four-weekly, and monthly pay runs using current GOV.UK employer tables.",
        howToUse: [
          "Open PAYE from the top menu and click an employer card.",
          "Set the pay period and From–To dates, review employees, and run pay.",
        ],
        href: "/clients?desk=payroll",
        ctaLabel: "Open PAYE",
        keywords: ["payroll", "paye", "pay run", "ni", "national insurance", "pension", "student loan", "tax code"],
      },
      {
        id: "payroll-documents",
        title: "Payslips, P60, P45, P11D & P32 hub",
        summary: "Generate and download payslips, year-end P60s, starter/leaver P45s, and P32.",
        details:
          "All statutory payroll documents and BACS summaries live in the employer’s Payroll Documents hub.",
        howToUse: [
          "Open an employer’s PAYE desk and click Documents.",
        ],
        href: "/clients?desk=payroll",
        ctaLabel: "Open PAYE",
        keywords: ["payslip", "p60", "p45", "p11d", "p32", "bacs", "documents"],
      },
      {
        id: "rti-fps-eps",
        title: "RTI submissions (FPS & EPS)",
        summary: "Prepare and submit Full Payment Submissions and Employer Payment Summaries.",
        details:
          "Validates RTI fields and submits to HMRC Gateway, including Employment Allowance and statutory recovery.",
        howToUse: [
          "After running a pay period, use the RTI FPS/EPS controls on the payroll desk.",
        ],
        href: "/clients?desk=payroll",
        ctaLabel: "Open PAYE",
        keywords: ["rti", "fps", "eps", "employment allowance", "hmrc", "submit"],
      },
    ],
  },
  {
    id: "sa",
    name: "Self Assessment (SA100 & SA800)",
    shortName: "Self Assessment",
    tagline: "Personal tax returns for sole traders, directors, landlords, and partners.",
    href: "/clients?desk=sa",
    accent: "bg-violet-50 text-violet-800 border-violet-200",
    features: [
      {
        id: "sa100-desk",
        title: "SA100 & supplementary pages",
        summary: "SA102 Employment, SA103 Self-employment, SA105 Property, Dividends, Savings.",
        details:
          "Uses official GOV.UK rates by tax year (2024–25, 2025–26, 2026–27) including Class 2/4 NI and Personal Allowance taper.",
        howToUse: [
          "Open Self Assessment from the top menu and click a person’s card.",
          "Pick the tax year and fill in each applicable income section.",
        ],
        href: "/clients?desk=sa",
        ctaLabel: "Open Self Assessment",
        keywords: ["sa100", "sa102", "sa103", "sa105", "self assessment", "sole trader", "director", "personal utr", "nino"],
      },
      {
        id: "sa-pdf-sa302",
        title: "Official HMRC PDF fill & SA302 calculation",
        summary: "Overlay figures onto official SA stationery and generate SA302 tax calculations.",
        details:
          "Produces print-ready HMRC SA100/SA102/SA103 PDFs and SA302 summaries you can email to the client.",
        howToUse: [
          "At the bottom of a person’s SA desk, open Tax calculation / review and download or email the draft.",
        ],
        href: "/clients?desk=sa",
        ctaLabel: "Open Self Assessment",
        keywords: ["sa302", "pdf", "stationery", "tax calculation", "email draft"],
      },
      {
        id: "sa800-partnerships",
        title: "Partnership returns (SA800)",
        summary: "Prepare partnership tax returns and partner profit shares.",
        details:
          "Dedicated SA800 workspace linked to partnership clients.",
        howToUse: [
          "Open a partnership client and select SA800.",
        ],
        href: "/clients?desk=sa",
        ctaLabel: "Open Self Assessment",
        keywords: ["sa800", "partnership", "partners", "profit share"],
      },
      {
        id: "bulk-prior-returns",
        title: "Bulk prior-year SA returns",
        summary: "Import or review prior-year Self Assessment figures in bulk.",
        details:
          "Speeds up onboarding new SA clients with prior-year balances and payments on account.",
        howToUse: [
          "Open Self Assessment → Bulk prior returns.",
        ],
        href: "/self-assessment/bulk-prior-returns",
        ctaLabel: "Open Bulk Prior Returns",
        keywords: ["prior year", "bulk", "payments on account", "roll forward"],
      },
    ],
  },
  {
    id: "bank-books",
    name: "Bank Statements & Books",
    shortName: "Bank & Books",
    tagline: "Multi-bank statement conversion, OCR, reconciliation, and Chart of Accounts.",
    href: "/clients",
    accent: "bg-cyan-50 text-cyan-800 border-cyan-200",
    features: [
      {
        id: "bank-converter-ocr",
        title: "Bank statement converter (PDF, CSV, Excel, photo)",
        summary: "Extract transactions from UK bank statements with multi-bank layout profiles.",
        details:
          "Parses statements, checks running-balance reconciliation badges, and flags any discrepancies.",
        howToUse: [
          "Open a client → Bank and upload a PDF, CSV, Excel file, or photo.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["bank", "statement", "pdf", "csv", "excel", "ocr", "reconcile", "transactions"],
      },
      {
        id: "books-coa-allocation",
        title: "Books & Chart of Accounts head allocation",
        summary: "Categorise transactions into accounting heads feeding VAT, SA, and Accounts.",
        details:
          "Allocate bank lines to turnover, purchases, staff costs, drawings, or balance-sheet heads so figures flow directly into returns.",
        howToUse: [
          "Open a client → Books (or Bank) and assign heads to transactions.",
        ],
        href: "/clients",
        ctaLabel: "Open Clients",
        keywords: ["books", "bookkeeping", "chart of accounts", "coa", "heads", "categorise", "ledger"],
      },
    ],
  },
  {
    id: "invoicing",
    name: "Invoicing & Payments",
    shortName: "Invoicing",
    tagline: "Create branded invoices, send online payment links, and track paid status.",
    href: "/invoices",
    accent: "bg-rose-50 text-rose-800 border-rose-200",
    features: [
      {
        id: "invoices-desk",
        title: "Practice & client invoicing",
        summary: "Issue VAT or non-VAT invoices with your practice letterhead.",
        details:
          "Manage all invoices from the main Invoices desk or per client, with automatic numbering and PDF downloads.",
        howToUse: [
          "Open Invoices from the top menu to create, send, or mark invoices paid.",
        ],
        href: "/invoices",
        ctaLabel: "Open Invoices",
        keywords: ["invoice", "invoicing", "billing", "pdf", "vat invoice"],
      },
      {
        id: "online-payment-links",
        title: "Online payment links & payment settings",
        summary: "Let clients pay invoices online via a shareable payment link.",
        details:
          "Connect your payment provider in Settings → Payments so every invoice includes a Pay now link.",
        howToUse: [
          "Configure your payment method in Settings → Payments, then share invoice links with clients.",
        ],
        href: "/settings/payments",
        ctaLabel: "Payment Settings",
        keywords: ["pay", "payment link", "stripe", "card", "checkout"],
      },
    ],
  },
  {
    id: "tasks-chat",
    name: "Tasks & Internal Team Chat",
    shortName: "Tasks & Chat",
    tagline: "Practice task board with urgency & deadlines plus Teams-style internal chat.",
    href: "/tasks",
    accent: "bg-teal-50 text-teal-900 border-teal-200",
    features: [
      {
        id: "team-tasks",
        title: "Team tasks with urgency & deadlines",
        summary: "4 urgency levels (Low, Medium, High, Urgent), due dates, and multi-assignee allocation.",
        details:
          "Admins can set and amend urgency, deadlines, and assignees. Team members see their assigned tasks, post progress comments, and mark tasks done.",
        howToUse: [
          "Open Tasks from the top menu.",
          "Click + New task to set title, details, urgency, deadline, and assignees.",
        ],
        href: "/tasks",
        ctaLabel: "Open Tasks",
        keywords: ["tasks", "todo", "urgency", "deadline", "due date", "assign", "comments", "admin"],
      },
      {
        id: "inbound-documents",
        title: "Inbound documents inbox",
        summary: "Dedicated practice inbox email that collects client documents into Tasks.",
        details:
          "Clients email records to your practice inbox address and they appear under Tasks → Documents ready to allocate to a client.",
        howToUse: [
          "Open Tasks → Documents to view incoming files and link them to a client.",
        ],
        href: "/tasks",
        ctaLabel: "Open Tasks",
        keywords: ["inbox", "documents", "email", "incoming", "attachments"],
      },
      {
        id: "team-chat-bubble",
        title: "Floating Team Chat (DMs & Team channel)",
        summary: "Microsoft Teams-style internal chat accessible from any page.",
        details:
          "Includes a shared # Team channel, 1-to-1 direct messages, message search, emojis, reactions, replies, and file attachments.",
        howToUse: [
          "Click Team Chat at the bottom-right of any page.",
          "Pick # Team channel or a teammate on the left to start messaging.",
        ],
        href: "/tasks",
        ctaLabel: "Open Tasks",
        keywords: ["chat", "team chat", "dm", "direct message", "channel", "emoji", "reactions", "files"],
      },
      {
        id: "chat-attach-client",
        title: "Attach company & SA profiles in chat",
        summary: "Share clickable company or Self Assessment client cards inside any message.",
        details:
          "Teammates can click an attached client card in chat to jump straight to that company or Self Assessment person.",
        howToUse: [
          "Open Team Chat, click the building icon (🏢) in the composer, search for a company or SA person, and send.",
        ],
        href: "/tasks",
        ctaLabel: "Open Tasks",
        keywords: ["attach client", "client card", "share client", "self assessment", "chat"],
      },
    ],
  },
  {
    id: "hmrc-ch",
    name: "HMRC & Rulebook",
    shortName: "HMRC & Rules",
    tagline: "In-app HMRC agent authorisation, connections, and GOV.UK tax rates.",
    href: "/settings/hmrc",
    accent: "bg-lime-50 text-lime-800 border-lime-200",
    features: [
      {
        id: "in-app-hmrc-auth",
        title: "Per-module HMRC Agent Authorisation",
        summary: "Request and check HMRC authorisation directly from each client’s VAT, PAYE, CT, or SA page.",
        details:
          "Shows Authorised, Pending, or Get authorised right on the module page, and displays live HMRC balance info where available.",
        howToUse: [
          "Open a client’s VAT, PAYE, Corporation Tax, or Self Assessment page.",
          "Click the Get authorised / Authorised button near the top.",
        ],
        href: "/settings/hmrc",
        ctaLabel: "HMRC Settings",
        keywords: ["hmrc", "authorisation", "agent", "arn", "connect", "authorised", "pending"],
      },
      {
        id: "hmrc-rulebook",
        title: "HMRC Rulebook (live rates & FAQs)",
        summary: "Official GOV.UK rates and FAQs for CT, VAT, SA, PAYE, and NI.",
        details:
          "In-app reference for current and upcoming tax years so accountants can verify bands and thresholds without leaving HydraTax.",
        howToUse: [
          "Go to Settings → HMRC rules.",
        ],
        href: "/settings/hmrc-rules",
        ctaLabel: "Open HMRC Rulebook",
        keywords: ["rulebook", "rates", "thresholds", "faq", "gov.uk", "tax bands", "allowance"],
      },
    ],
  },
  {
    id: "settings-security",
    name: "Team, Security & Settings",
    shortName: "Settings",
    tagline: "Multi-module team access, invites, 2FA, letterhead, privacy, and logs.",
    href: "/settings/team",
    accent: "bg-slate-100 text-slate-800 border-slate-200",
    features: [
      {
        id: "team-multi-module",
        title: "Multi-module team access & Admin role",
        summary: "Grant any combination of Full, Payroll, VAT, CT, Invoices, SA, or Admin-only access.",
        details:
          "Invite staff with a branded email; they simply set their password and land directly on their granted module.",
        howToUse: [
          "Open Settings → Team.",
          "Enter the teammate’s email, tick their modules, and click Invite.",
        ],
        href: "/settings/team",
        ctaLabel: "Open Team Settings",
        keywords: ["team", "invite", "access", "permissions", "admin", "staff", "password"],
      },
      {
        id: "security-2fa",
        title: "2FA, trusted devices & password protection",
        summary: "Two-factor authentication, session expiry, and password lock controls.",
        details:
          "Protects practice data with email/OTP 2FA, untrusted-device session expiry, and optional password protection.",
        howToUse: [
          "Open Settings → Password protection or Account to manage security.",
        ],
        href: "/settings/password-protection",
        ctaLabel: "Security Settings",
        keywords: ["2fa", "security", "password", "trusted device", "session", "otp"],
      },
      {
        id: "letterhead-branding",
        title: "Practice letterhead & branded emails",
        summary: "Customise your firm’s logo and letterhead on PDFs and client emails.",
        details:
          "Applies your practice details across invoices, accounts packs, and outgoing emails.",
        howToUse: [
          "Open Settings → Letterhead.",
        ],
        href: "/settings/letterhead",
        ctaLabel: "Letterhead Settings",
        keywords: ["letterhead", "logo", "branding", "email", "footer"],
      },
      {
        id: "channels-logs-privacy",
        title: "Channels, activity logs, tickets & GDPR privacy",
        summary: "Configure WhatsApp/email channels, audit logs, support tickets, and data rights.",
        details:
          "Full visibility into practice activity, client communication channels, and GDPR export/deletion controls.",
        howToUse: [
          "Open Settings and pick Channels, Logs, Tickets, or Privacy.",
        ],
        href: "/settings/account",
        ctaLabel: "Account Settings",
        keywords: ["channels", "whatsapp", "logs", "audit", "tickets", "privacy", "gdpr", "subscription"],
      },
    ],
  },
];

export type FeatureSearchHit = {
  module: FeatureModule;
  feature: FeatureNode;
  score: number;
};

/**
 * Plain-English search across all modules and features.
 * Powers "Ask about a feature" in both the Help bubble and /features.
 */
export function searchFeatureMap(rawQuery: string): FeatureSearchHit[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const tokens = q
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return [];

  const hits: FeatureSearchHit[] = [];

  for (const mod of FEATURE_MODULES) {
    const modText = `${mod.name} ${mod.shortName} ${mod.tagline}`.toLowerCase();

    for (const feature of mod.features) {
      const title = feature.title.toLowerCase();
      const summary = feature.summary.toLowerCase();
      const details = feature.details.toLowerCase();
      const steps = feature.howToUse.join(" ").toLowerCase();
      const kw = feature.keywords.join(" ").toLowerCase();

      let score = 0;
      if (title.includes(q)) score += 12;
      if (summary.includes(q)) score += 8;
      if (kw.includes(q)) score += 8;

      for (const token of tokens) {
        if (title.includes(token)) score += 5;
        if (kw.includes(token)) score += 4;
        if (summary.includes(token)) score += 3;
        if (modText.includes(token)) score += 2;
        if (details.includes(token) || steps.includes(token)) score += 1;
      }

      if (score > 0) {
        hits.push({ module: mod, feature, score });
      }
    }
  }

  return hits.sort((a, b) => b.score - a.score);
}

export function getTotalFeatureCount(): number {
  return FEATURE_MODULES.reduce((sum, m) => sum + m.features.length, 0);
}
