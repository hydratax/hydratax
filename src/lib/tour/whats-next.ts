import { driver, type DriveStep } from "driver.js";

type NextStepCandidate = {
  selector?: string;
  title: string;
  description: string;
  /** If true, include this step even if its element is not currently expanded on screen. */
  alwaysInclude?: boolean;
};

function isVisible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveNextSteps(pathname: string): DriveStep[] {
  const candidates: NextStepCandidate[] = [];

  if (pathname.startsWith("/clients/new")) {
    candidates.push(
      {
        selector: "main form",
        title: "Step 1 · Enter your personal details",
        description:
          "Enter your full name, Personal UTR, National Insurance number, date of birth, and contact details, then click Create to open your Self Assessment workspace.",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Upload bank statements & P60/P45",
        description:
          "Next, upload your 6 April – 5 April bank statements (PDF or CSV) and any P60/P45 PDFs so HydraTax can extract and categorise your figures automatically.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Review SA302 & submit to HMRC",
        description:
          "Allocate your figures to SA100 boxes, review your live SA302 tax estimate, sign the declaration, and submit directly to HMRC.",
        alwaysInclude: true,
      },
    );
  } else if (pathname.includes("/self-assessment")) {
    candidates.push(
      {
        selector: '[data-tour="sa-person-profile"]',
        title: "Check your personal details",
        description:
          "Confirm your Personal UTR, National Insurance number, date of birth, and address — HMRC requires these before you can submit.",
      },
      {
        selector: '[data-tour="sa-tax-years"]',
        title: "Open your 2025–26 tax return",
        description:
          "Click Open return on your 2025–26 tax year card to enter or review your SA100 return.",
      },
      {
        selector: '[data-tour="sa-income-types"]',
        title: "Choose your income types (TR2)",
        description:
          "Tick Yes for each income source you had between 6 April and 5 April — Employment, Self-employment, UK Property, etc. — then click Save & continue.",
        alwaysInclude: true,
      },
      {
        selector: '[data-tour="sa-bank-upload"]',
        title: "Upload your bank statements (6 Apr – 5 Apr)",
        description:
          "Upload your PDF or CSV bank statements covering the tax year. CSV files save straight into your books; for PDFs, select them and click Convert/Allocate.",
        alwaysInclude: true,
      },
      {
        selector: '[data-tour="sa-reassign-bank"]',
        title: "Review & reassign bank transactions",
        description:
          "Check your categorised transactions here. Rename banks, remove duplicates, or move any transaction to a different category if needed.",
      },
      {
        selector: '[data-tour="sa-bank-allocations"]',
        title: "Allocate bank figures to SA100 boxes",
        description:
          "Expand your tax year card inside Form Allocations, confirm the suggested SA form (SA102, SA103F, or SA105) for each head, and click Allocate to populate your return.",
        alwaysInclude: true,
      },
      {
        selector: "#sa100-wizard",
        title: "Complete each income & relief step",
        description:
          "Work through each selected income page one by one: upload your P60/P45 PDF on Employment (SA102), review Self-employment (SA103F) & UK Property (SA105), then add any Interest, Dividends, or Reliefs (TR3–TR5).",
        alwaysInclude: true,
      },
      {
        title: "Check your live SA302 tax calculation",
        description:
          "Review the Tax estimate panel on the right — it updates live as you enter or toggle income, showing Income Tax, Class 4 NIC, tax already deducted, and Payments on Account.",
        alwaysInclude: true,
      },
      {
        title: "Sign the Declaration (TR7–TR8)",
        description:
          "On the Declaration step, confirm today’s date and tick the declaration confirming your return is complete and accurate to the best of your knowledge.",
        alwaysInclude: true,
      },
      {
        title: "Submit directly to HMRC & download PDFs",
        description:
          "On the final Review & submit step, enter your Government Gateway ID and password, click Submit to HMRC, and download your filed SA100, SA302 calculation, and HMRC receipt.",
        alwaysInclude: true,
      },
    );
  } else if (pathname.includes("/payroll")) {
    candidates.push(
      {
        selector: "main",
        title: "Step 1 · Confirm employer PAYE details",
        description:
          "Check the Employer PAYE reference (e.g. 123/AB45678), Accounts Office reference, and pay frequency (monthly/weekly) before running payroll.",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Add or review employees",
        description:
          "Ensure each employee has their National Insurance number, tax code, NI category (e.g. A), starter declaration / P45 details, and student loan or pension settings.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Run payroll for the pay period",
        description:
          "Enter gross pay, overtime, bonuses, or statutory pay (SSP/SMP/SPP). HydraTax automatically calculates PAYE Income Tax, Employee & Employer NI, AE pension, and student loan deductions.",
        alwaysInclude: true,
      },
      {
        title: "Step 4 · Review payslips & BACS / P32 totals",
        description:
          "Check each employee’s net pay and download or email payslips, then verify the P32 Employer Payment Summary (PAYE + NI due to HMRC by the 22nd of the next month).",
        alwaysInclude: true,
      },
      {
        title: "Step 5 · Submit RTI FPS to HMRC (on or before payday)",
        description:
          "Enter your Government Gateway credentials and click Submit FPS to HMRC on or before the pay date. If claiming Employment Allowance or statutory recovery, submit an EPS by the 19th.",
        alwaysInclude: true,
      },
      {
        title: "Step 6 · Year-end P60s & HMRC receipt",
        description:
          "Keep your HMRC correlation ID receipt and, after Month 12, generate P60 certificates for every employee employed on 5 April.",
        alwaysInclude: true,
      },
    );
  } else if (pathname.includes("/vat")) {
    candidates.push(
      {
        selector: "main",
        title: "Step 1 · Connect HMRC MTD VAT & check VRN",
        description:
          "Confirm the client’s 9-digit VAT Registration Number (VRN) and authorise HydraTax with HMRC Making Tax Digital (MTD) so open VAT obligations load automatically.",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Select the open VAT return period",
        description:
          "Pick the open VAT quarter/month from the HMRC obligations list so the exact period start, end, and due date are locked in.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Upload sales & purchase records / bank statements",
        description:
          "Import CSV/PDF bank statements or enter sales and purchase invoices. HydraTax separates Standard (20%), Reduced (5%), Zero-rated (0%), and Exempt items.",
        alwaysInclude: true,
      },
      {
        title: "Step 4 · Review VAT Boxes 1–9",
        description:
          "Check Box 1 (VAT due on sales), Box 4 (VAT reclaimed on purchases), Box 5 (Net VAT payable/repayable), and Boxes 6–7 (total net sales & purchases).",
        alwaysInclude: true,
      },
      {
        title: "Step 5 · Confirm MTD declaration & submit to HMRC",
        description:
          "Tick the statutory VAT declaration confirming the figures are true and complete, click Submit VAT Return to HMRC, and save the HMRC receipt & charge reference.",
        alwaysInclude: true,
      },
    );
  } else if (
    pathname.includes("/accounts-pack") ||
    pathname.includes("/year-end")
  ) {
    candidates.push(
      {
        selector: "main",
        title: "Step 1 · Confirm accounting period & company details",
        description:
          "Check the company number, registered office, director(s), and accounting period dates (period start & period end) against Companies House.",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Upload & categorise bank statements",
        description:
          "Import the full year’s bank statements in Books/Bank, reconcile balances, and allocate bank heads to P&L and Balance Sheet lines.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Review Profit & Loss (P&L) & Corporation Tax charge",
        description:
          "Check Turnover, Cost of sales, Staff costs, Depreciation, and Other charges. HydraTax auto-computes the Corporation Tax charge (19% / 25% / marginal relief) with editable override.",
        alwaysInclude: true,
      },
      {
        title: "Step 4 · Balance the Balance Sheet (FRS 105 / FRS 102 1A)",
        description:
          "Enter Fixed assets, Current assets, and Creditors falling due within one year (including unpaid CT, VAT, PAYE, and accruals). Confirm Net assets equal Capital & reserves.",
        alwaysInclude: true,
      },
      {
        title: "Step 5 · Director approval & preview statutory accounts",
        description:
          "Preview the statutory PDF & iXBRL accounts pack, send to the director for approval, and record the approval date and signing director.",
        alwaysInclude: true,
      },
      {
        title: "Step 6 · File iXBRL accounts to Companies House",
        description:
          "Submit the micro/small iXBRL accounts directly to Companies House and save the filing receipt, then proceed to Corporation Tax (CT600).",
        alwaysInclude: true,
      },
    );
  } else if (pathname.includes("/invoices")) {
    candidates.push(
      {
        selector: "main",
        title: "Step 1 · Create a new invoice",
        description:
          "Click New invoice, pick the client/customer, invoice date, due date, and sequential invoice number.",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Add line items & VAT rates",
        description:
          "Enter descriptions, quantities, unit prices, and VAT treatment (20% standard, 5% reduced, 0% zero-rated, or No VAT if not VAT-registered).",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Preview PDF & check payment details",
        description:
          "Verify your bank sort code, account number, payment reference, and branding on the invoice preview.",
        alwaysInclude: true,
      },
      {
        title: "Step 4 · Send to client & track payment",
        description:
          "Email the invoice directly to the client or download the PDF. Once paid, mark it as Paid so it stays in sync with VAT and year-end accounts.",
        alwaysInclude: true,
      },
    );
  } else if (pathname.includes("/corporation-tax")) {
    candidates.push(
      {
        selector: "main",
        title: "Step 1 · Confirm Company UTR & CT accounting period",
        description:
          "Verify the 10-digit Company UTR (distinct from any director’s Personal UTR), Company Number, and CT600 accounting period dates (max 12 months per CT600).",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Pull profit from Year-End Accounts",
        description:
          "Import Turnover and Profit before tax from your approved Accounts Production draft so the CT600 and statutory iXBRL accounts match.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Add tax adjustments & capital allowances",
        description:
          "Add back disallowable expenses (e.g. client entertaining, depreciation) and claim Capital Allowances (AIA / Full Expensing / WDA) or brought-forward trading losses.",
        alwaysInclude: true,
      },
      {
        title: "Step 4 · Review Corporation Tax computation",
        description:
          "Check Taxable Total Profits (TTP), associated companies count, and the calculated CT liability (19% small profits ≤£50k, 25% main >£250k, marginal relief in between).",
        alwaysInclude: true,
      },
      {
        title: "Step 5 · Attach iXBRL accounts & CT computation",
        description:
          "Confirm both the iXBRL statutory accounts and the iXBRL Corporation Tax computation are attached and pass schema checks.",
        alwaysInclude: true,
      },
      {
        title: "Step 6 · Submit CT600 to HMRC",
        description:
          "Enter your Government Gateway ID and password, click Submit CT600 to HMRC, and download the filed CT600 PDF, computation, and HMRC correlation receipt. Pay CT within 9 months and 1 day of period end.",
        alwaysInclude: true,
      },
    );
  } else if (pathname.includes("/bank")) {
    candidates.push(
      {
        selector: "[data-bank-desk]",
        title: "Step 1 · Upload your bank statements",
        description:
          "Upload your PDF or CSV bank statements covering 6 April – 5 April here.",
        alwaysInclude: true,
      },
      {
        title: "Step 2 · Open Self Assessment to convert & allocate",
        description:
          "Click Open Self Assessment below the card to convert PDFs, review categories, and allocate totals straight to your SA100 boxes.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Review SA302 & submit to HMRC",
        description:
          "Complete any remaining SA100 steps, verify your live SA302 tax calculation, sign the declaration, and submit directly to HMRC.",
        alwaysInclude: true,
      },
    );
  } else if (pathname === "/clients") {
    candidates.push(
      {
        selector: '[data-tour="sa-start-card"]',
        title: "Step 1 · Start your Self Assessment",
        description:
          "Click the button here to enter your personal details (Personal UTR & NINO) and open your Self Assessment desk.",
      },
      {
        selector: '[data-tour="dashboard-clients"]',
        title: "Step 1 · Open a client desk",
        description:
          "Select a client from the list or add a new client to open their tax workspace.",
      },
      {
        title: "Step 2 · Upload statements & allocate figures",
        description:
          "Inside your workspace, upload 6 April – 5 April bank statements and any P60/P45 PDFs, then allocate totals into your SA100 return.",
        alwaysInclude: true,
      },
      {
        title: "Step 3 · Review SA302 & submit to HMRC",
        description:
          "Check your live SA302 tax calculation, sign the Declaration (TR7–TR8), and submit directly to HMRC with your Government Gateway credentials.",
        alwaysInclude: true,
      },
    );
  } else if (pathname === "/dashboard") {
    candidates.push(
      {
        selector: '[data-tour="dashboard-services"]',
        title: "Step 1 · Pick a filing service",
        description:
          "Choose Self Assessment, Corporation Tax, VAT, or PAYE to open your active filings.",
      },
      {
        selector: '[data-tour="dashboard-clients"]',
        title: "Step 2 · Open a client workspace",
        description:
          "Select any client below to prepare books, allocate figures, and submit directly to HMRC.",
      },
    );
  }

  const steps: DriveStep[] = [];
  for (const c of candidates) {
    const el = c.selector ? document.querySelector(c.selector) : null;
    if (c.selector && isVisible(el)) {
      steps.push({
        element: c.selector,
        popover: {
          title: c.title,
          description: c.description,
          side: "bottom",
          align: "center",
        },
      });
    } else if (c.alwaysInclude) {
      steps.push({
        popover: {
          title: c.title,
          description: c.description,
        },
      });
    }
  }

  if (steps.length === 0) {
    steps.push({
      popover: {
        title: "What's next",
        description:
          "Use the navigation tabs at the top to open your Self Assessment return, upload bank statements in Books, review your SA302 calculation, and submit directly to HMRC.",
      },
    });
  }

  return steps;
}

/**
 * Spotlight the complete end-to-end next steps through to HMRC submission
 * using a bubbly Driver.js guide with Next / Back buttons.
 */
export function highlightWhatsNext(pathname: string) {
  const steps = resolveNextSteps(pathname);

  const instance = driver({
    animate: true,
    allowClose: true,
    smoothScroll: true,
    showProgress: steps.length > 1,
    progressText: "Step {{current}} of {{total}}",
    showButtons: ["next", "previous", "close"],
    nextBtnText: "Next →",
    prevBtnText: "← Back",
    doneBtnText: "Got it ✓",
    overlayColor: "rgba(15, 23, 42, 0.55)",
    stagePadding: 12,
    stageRadius: 20,
    popoverClass: "hydratax-tour-popover hydratax-whats-next-popover",
    steps,
  });

  instance.drive();
}
