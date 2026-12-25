import type { Side, Alignment } from "driver.js";

export interface TourStepConfig {
  /** CSS selector (e.g. `[data-tour="dashboard-services"]`). Optional for centered welcome steps. */
  element?: string;
  title: string;
  description: string;
  side?: Side;
  align?: Alignment;
}

export const TOUR_STORAGE_KEY = "hydratax:dashboard-tour:status:v1";

/**
 * Centralized Driver.js onboarding walkthrough for signed-in users.
 * Edit titles, descriptions, or target selectors here to update the tour.
 */
export const DASHBOARD_TOUR_STEPS: TourStepConfig[] = [
  {
    element: '[data-tour="dashboard-hero"]',
    title: "Welcome to Your HydraTax Desk",
    description:
      "This is your practice overview — see your client count, HMRC environment status, and active plan at a glance.",
    side: "bottom",
    align: "start",
  },
  {
    element: '[data-tour="dashboard-services"]',
    title: "Your Filing Services",
    description:
      "Jump straight into Self Assessment, CT600 & Accounts Production, MTD VAT, PAYE / RTI payroll, Company Secretarial, or Invoices.",
    side: "top",
    align: "center",
  },
  {
    element: '[data-tour="dashboard-clients"]',
    title: "Clients, Stats & Quick Search",
    description:
      "Filter by service, search clients by name, NI number, UTR, postcode or phone, and open any client desk in one click.",
    side: "top",
    align: "center",
  },
  {
    element: '[data-tour="dashboard-tasks"]',
    title: "Tasks & Team Updates",
    description:
      "Track assigned work, unread team messages, and deadlines across your practice.",
    side: "bottom",
    align: "end",
  },
  {
    element: '[data-tour="app-services"]',
    title: "Quick Navigation Menu",
    description:
      "Switch between Corporation Tax, VAT, Self Assessment, PAYE, and Companies House filings from any page.",
    side: "bottom",
    align: "start",
  },
  {
    element: '[data-tour="app-account"]',
    title: "Settings & HMRC Connection",
    description:
      "Configure HMRC credentials, practice branding, team roles, audit logs, and security from your account menu.",
    side: "bottom",
    align: "end",
  },
  {
    element: '[data-tour="help-bubble-btn"]',
    title: "Always Know What’s Next",
    description:
      "Not sure what to do next on any screen? Open the Help bubble here and click “What’s next?” — it will highlight the exact next step you should take.",
    side: "top",
    align: "start",
  },
  {
    element: '[data-tour="tour-replay-btn"]',
    title: "Replay This Walkthrough Anytime",
    description:
      "Click this ? button in the bottom-left corner whenever you want to revisit the guided tour.",
    side: "top",
    align: "start",
  },
];

export const FILER_WORKSPACE_TOUR_STEPS: TourStepConfig[] = [
  {
    title: "Welcome to Your Self Assessment Guide",
    description:
      "Never filed Self Assessment before? Don’t worry — we’ll walk you through every step from opening your return to pulling figures from your bank statements and submitting directly to HMRC.",
  },
  {
    element: '[data-tour="sa-start-card"]',
    title: "Step 1 · Start Your Self Assessment",
    description:
      "Follow these three steps: enter your personal details (NINO & Personal UTR), add your income & expenses, then review your instant SA302 calculation before submitting to HMRC.",
    side: "top",
    align: "center",
  },
  {
    element: '[data-tour="sa-person-profile"]',
    title: "Step 1 · Check Your Personal Details",
    description:
      "Make sure your Personal UTR, National Insurance number, date of birth, and address are complete — HMRC requires these before you can submit.",
    side: "bottom",
    align: "start",
  },
  {
    element: '[data-tour="sa-tax-years"]',
    title: "Step 2 · Open Your Tax Return",
    description:
      "Click your 2025–26 tax year card to open your SA100 return. You can save drafts anytime and come back later.",
    side: "bottom",
    align: "start",
  },
  {
    element: '[data-tour="sa-income-types"]',
    title: "Step 3 · Choose Your Income Types",
    description:
      "Tick every source of income you received between 6 April and 5 April — Employment, Self-employment, UK Property (rental), Dividends, or Savings.",
    side: "top",
    align: "center",
  },
  {
    element: '[data-tour="sa-pull-bank"]',
    title: "Step 4 · Pull Values From Your Bank",
    description:
      "Every income card includes a “Pull values from bank” button. Click it to jump straight to bank statement upload instead of typing figures by hand.",
    side: "bottom",
    align: "start",
  },
  {
    element: '[data-tour="sa-bank-upload"]',
    title: "Step 5 · Upload Bank Statements (6 Apr – 5 Apr)",
    description:
      "Upload PDF, CSV, or Excel bank statements covering the tax year. HydraTax reads every transaction and intelligently suggests which income section it belongs to — e.g. regular monthly payments from an individual → Rental income, consistent payments from a company → Employment income.",
    side: "top",
    align: "center",
  },
  {
    element: '[data-tour="sa-bank-allocations"]',
    title: "Step 6 · Review & Allocate to Your Return",
    description:
      "Nothing is pushed to your tax form automatically. Review the suggested figures here, switch any allocation head if needed, and click Allocate when you’re happy.",
    side: "top",
    align: "center",
  },
  {
    element: '[data-tour="client-tabs"]',
    title: "Your Workspace Tabs",
    description:
      "Switch between Overview, Books (bank statements & receipts), and your Self Assessment return anytime from here.",
    side: "bottom",
    align: "start",
  },
  {
    element: '[data-tour="app-account"]',
    title: "Account & Security",
    description:
      "Manage your login, two-factor authentication, and active plan here. Your Self Assessment PDFs are protected by your date of birth by default.",
    side: "bottom",
    align: "end",
  },
  {
    element: '[data-tour="help-bubble-btn"]',
    title: "Always Know What’s Next",
    description:
      "Not sure what to do next on any screen? Open the Help bubble here and click “What’s next?” — it will highlight the exact next step you should take.",
    side: "top",
    align: "start",
  },
  {
    element: '[data-tour="tour-replay-btn"]',
    title: "Replay This Guide Anytime",
    description:
      "Need a refresher on any step? Click this highlighted ? button in the bottom-left corner whenever you want to replay the tour.",
    side: "top",
    align: "start",
  },
];

export function getTourStepsForPath(pathname: string): TourStepConfig[] {
  if (pathname === "/dashboard") return DASHBOARD_TOUR_STEPS;
  return FILER_WORKSPACE_TOUR_STEPS;
}
