import type { YearEndAccountsDraft, StatementAmount } from "@/server/accounts/year-end-from-bank";
import { NOTE8_KEYS, type Note8Key } from "@/lib/bank-categories";

const NOTE8_GROUPS: Array<{ title: string; keys: Note8Key[] }> = [
  {
    title: "Directors, Employees and Subcontractor Costs",
    keys: ["directors_remuneration", "salaries", "subcontractors"],
  },
  {
    title: "Legal and Professional Costs",
    keys: ["accountancy", "consultancy", "legal_professional"],
  },
  {
    title: "Property Costs",
    keys: ["rent_rates"],
  },
  {
    title: "General Administrative Expenses",
    keys: [
      "advertising",
      "bank_charges",
      "depreciation",
      "insurance",
      "finance",
      "travel",
      "fuel",
      "admin_office",
      "admin_expenses",
    ],
  },
];

export type AccountsPackCompany = {
  name: string;
  companyNumber: string;
  registeredOffice: string[];
  directors: string[];
  principalActivity: string;
  accountantsName?: string;
  accountantsAddress?: string[];
  bankers?: string;
  approvalDate?: string; // ISO
};

/** Narrow placeholder — avoid wide em-dashes in money columns. */
const EMPTY = "–";

function gbp(pence: number, blankZero = false): string {
  if (blankZero && pence === 0) return EMPTY;
  const neg = pence < 0;
  const abs = Math.abs(pence) / 100;
  const formatted = abs.toLocaleString("en-GB", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return neg ? `(${formatted})` : formatted;
}

function gbpOrDash(pence: StatementAmount | undefined, blankZero = false): string {
  if (pence === null || pence === undefined) return EMPTY;
  return gbp(pence, blankZero);
}

function hasUsefulText(value: string | null | undefined): boolean {
  const t = (value ?? "").trim();
  return Boolean(t) && t !== "-" && t !== "–" && t !== "—";
}

function yearLabel(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function yearShort(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return iso.slice(0, 4);
}

/**
 * Digitus-style financial statements HTML (print → PDF).
 * Template reference: docs/templates/year-end-accounts-template.pdf
 */
export function renderYearEndAccountsHtml(
  company: AccountsPackCompany,
  draft: YearEndAccountsDraft,
  prior?: Partial<YearEndAccountsDraft> | null,
  opts?: { showPriorYear?: boolean },
): string {
  const showPrior = Boolean(opts?.showPriorYear);
  const endLabel = yearLabel(draft.periodEnd);
  const startLabel = yearLabel(draft.periodStart);
  const y = yearShort(draft.periodEnd);
  const py = prior?.periodEnd ? yearShort(prior.periodEnd) : String(Number(y) - 1);
  const director = company.directors[0] ?? "Director";
  const approval =
    company.approvalDate && /^\d{4}-\d{2}-\d{2}$/.test(company.approvalDate)
      ? company.approvalDate.split("-").reverse().join("/")
      : new Date().toLocaleDateString("en-GB");
  const accountants = company.accountantsName ?? "HydraTax";
  const office = company.registeredOffice.filter(Boolean);
  const note8 = draft.note8;
  const priorNote8 = prior?.note8;
  const note1 = draft.note1;
  const note2 = draft.note2;
  const tb = draft.trialBalance ?? [];

  const n1Cell = (pence: number) => gbp(pence, true);

  const plRow = (
    label: string,
    cur: StatementAmount | number,
    prev?: StatementAmount | number | null,
    note?: string,
    negate = false,
  ) => {
    const fmt = (v: StatementAmount | number | null | undefined) => {
      if (v === null || v === undefined) return EMPTY;
      const n = negate ? -(v as number) : (v as number);
      return gbp(n);
    };
    return `
    <tr>
      <td>${label}</td>
      <td class="note">${note ?? ""}</td>
      <td class="num">${fmt(cur)}</td>
      ${showPrior ? `<td class="num">${prev === undefined ? EMPTY : fmt(prev)}</td>` : ""}
    </tr>`;
  };

  const note8Rows = NOTE8_GROUPS.map((group) => {
    const rows = group.keys
      .map((k) => {
        const cur = note8[k] ?? 0;
        const prev = priorNote8?.[k];
        if (cur === 0 && (!prev || prev === 0)) return "";
        return `<tr>
      <td style="padding-left:12px">${draft.note8Labels[k]}</td>
      <td class="num">${gbp(cur)}</td>
      ${showPrior ? `<td class="num">${prev === undefined ? EMPTY : gbp(prev)}</td>` : ""}
    </tr>`;
      })
      .join("");
    if (!rows) return "";
    return `<tr class="group-head"><td colspan="${showPrior ? 3 : 2}">${group.title}</td></tr>${rows}`;
  }).join("");

  const customNote8Rows = Object.entries(draft.customExpensesPence)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([label, amount]) => `<tr>
      <td style="padding-left:12px">${escapeHtml(label)}</td>
      <td class="num">${gbp(amount)}</td>
      ${showPrior ? `<td class="num">${EMPTY}</td>` : ""}
    </tr>`,
    )
    .join("");

  const bankersBlock = hasUsefulText(company.bankers)
    ? `<div class="info-row"><div class="info-label">Bankers</div><div class="info-value">${escapeHtml(company.bankers!.trim())}</div></div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(company.name)} - Financial Statements ${endLabel}</title>
<style>
  /* Zero @page margin suppresses browser URL / date headers in Chromium print. */
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: "Times New Roman", Times, serif;
    color: #111;
    font-size: 10.5pt;
    line-height: 1.42;
    background: #e5e7eb;
    counter-reset: page 0;
  }
  h1, h2, h3 { font-weight: 700; letter-spacing: 0.02em; }
  p { margin: 0 0 8pt; }

  .cover, .index-page, .page {
    width: 210mm;
    min-height: 297mm;
    padding: 22mm 20mm 24mm 20mm;
    position: relative;
    background: #fff;
    margin: 14px auto;
    box-shadow: 0 2px 14px rgba(0, 0, 0, 0.12);
    page-break-after: always;
    break-after: page;
    display: flex;
    flex-direction: column;
  }
  .page:last-of-type {
    page-break-after: auto;
    break-after: auto;
  }

  /* Cover page centered vertically with formal statutory frame */
  .cover {
    justify-content: center;
    align-items: center;
    text-align: center;
  }
  .cover-frame {
    width: 100%;
    max-width: 150mm;
    border-top: 1.5pt solid #111;
    border-bottom: 1.5pt solid #111;
    padding: 24mm 12mm;
  }
  .cover .co-num {
    font-size: 10.5pt;
    letter-spacing: 0.08em;
    color: #444;
    margin-bottom: 14mm;
    text-transform: uppercase;
  }
  .cover h1 {
    font-size: 19pt;
    line-height: 1.3;
    margin: 0 0 14mm;
    text-transform: uppercase;
  }
  .cover .meta {
    margin: 0;
    font-size: 12pt;
    line-height: 1.7;
  }

  /* Numbered pages: footer pinned to the bottom of the 297mm A4 sheet */
  .page {
    counter-increment: page;
  }
  .page::after {
    content: "Page " counter(page);
    position: absolute;
    bottom: 11mm;
    left: 20mm;
    right: 20mm;
    padding-top: 4pt;
    border-top: 0.5pt solid #ccc;
    text-align: center;
    font-size: 9.5pt;
    color: #555;
  }

  .company {
    text-align: center;
    font-weight: 700;
    font-size: 12pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-bottom: 2mm;
  }
  .section-title {
    text-align: center;
    margin: 2mm 0 2mm;
    font-size: 13pt;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .period-sub {
    text-align: center;
    color: #444;
    font-size: 9.5pt;
    letter-spacing: 0.03em;
    padding-bottom: 4mm;
    margin-bottom: 6mm;
    border-bottom: 0.75pt solid #222;
  }

  .subnote {
    break-inside: avoid;
    page-break-inside: avoid;
    margin-top: 4.5mm;
    margin-bottom: 2.5mm;
  }
  .subnote h3 {
    font-size: 10.5pt;
    margin: 0 0 3pt;
    break-after: avoid;
    page-break-after: avoid;
  }
  .notes-compact .subnote {
    margin-top: 3.5mm;
    margin-bottom: 2mm;
  }
  .notes-compact table.fin td,
  .notes-compact table.fin th {
    padding: 1.8pt 5pt;
    font-size: 9.8pt;
  }

  table.fin {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4pt;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  table.fin tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  table.fin td, table.fin th {
    padding: 3pt 6pt;
    vertical-align: top;
  }
  table.fin td:first-child {
    white-space: nowrap;
    padding-right: 10pt;
  }
  table.fin th {
    text-align: right;
    font-weight: 700;
    border-bottom: 1pt solid #222;
  }
  table.fin td.num, table.fin th.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    width: 18%;
  }
  table.fin td.note {
    width: 10%;
    text-align: center;
    color: #444;
  }
  .group-head td {
    font-weight: 700;
    padding-top: 6pt;
  }

  .center { text-align: center; }
  .muted { color: #444; }
  .info-block { margin-top: 10mm; max-width: 155mm; }
  .info-row {
    display: grid;
    grid-template-columns: 44mm 1fr;
    gap: 4mm 8mm;
    margin: 0 0 6mm;
    align-items: start;
  }
  .info-label { font-weight: 700; }
  .info-value { line-height: 1.45; }
  .sig { margin-top: 14mm; }
  .small { font-size: 9.5pt; line-height: 1.38; }
  ul.plain { list-style: none; padding: 0; margin: 6pt 0 10pt; }
  ul.plain li { margin-bottom: 5pt; padding-left: 12pt; position: relative; }
  ul.plain li::before { content: "•"; position: absolute; left: 0; }

  .toolbar {
    position: sticky; top: 0; z-index: 5;
    display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end;
    padding: 10px 14px; background: #0b3d4a; color: #fff;
    font-family: system-ui, sans-serif; font-size: 13px;
  }
  .toolbar .hint { margin-right: auto; opacity: .85; font-size: 12px; max-width: 52ch; }
  .toolbar button, .toolbar a {
    background: #f4efe6; color: #0b3d4a; border: 0; border-radius: 8px;
    padding: 8px 12px; font-weight: 600; cursor: pointer; text-decoration: none;
  }
  @media print {
    html, body { background: #fff !important; }
    .toolbar { display: none !important; }
    .cover, .index-page, .page {
      margin: 0 !important;
      box-shadow: none !important;
      width: 210mm;
      min-height: 297mm;
    }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <span class="hint">Print tip: turn off Headers and footers in the print dialog so only one page number appears.</span>
    <button type="button" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <section class="cover">
    <div class="cover-frame">
      <p class="co-num">Company Number: ${escapeHtml(hasUsefulText(company.companyNumber) ? company.companyNumber : EMPTY)}</p>
      <h1>${escapeHtml(company.name.toUpperCase())}</h1>
      <p class="meta"><strong>FINANCIAL STATEMENTS</strong><br/>FOR THE PERIOD ENDED<br/><strong>${escapeHtml(endLabel.toUpperCase())}</strong></p>
    </div>
  </section>

  <section class="index-page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Index to the Financial Statements</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <table class="fin" style="margin-top:10mm">
      <thead>
        <tr><th style="text-align:left">CONTENTS</th><th class="num">PAGE</th></tr>
      </thead>
      <tbody>
        <tr><td>Company Information</td><td class="num">1</td></tr>
        <tr><td>Director's Report</td><td class="num">2</td></tr>
        <tr><td>Statement of Director's Responsibilities</td><td class="num">3</td></tr>
        <tr><td>Accountant's Report</td><td class="num">4</td></tr>
        <tr><td>Balance Sheet</td><td class="num">5</td></tr>
        <tr><td>Profit and Loss Account</td><td class="num">6</td></tr>
        <tr><td>Notes to the Accounts</td><td class="num">7–9</td></tr>
        <tr><td>Trial Balance</td><td class="num">10</td></tr>
      </tbody>
    </table>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Company Information</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <div class="info-block">
      <div class="info-row"><div class="info-label">Director</div><div class="info-value">${escapeHtml(director)}</div></div>
      <div class="info-row"><div class="info-label">Company Number</div><div class="info-value">${escapeHtml(hasUsefulText(company.companyNumber) ? company.companyNumber : EMPTY)}</div></div>
      <div class="info-row"><div class="info-label">Registered Office</div><div class="info-value">${office.map(escapeHtml).join("<br/>") || EMPTY}</div></div>
      <div class="info-row"><div class="info-label">Accountants</div><div class="info-value">${escapeHtml(accountants)}${(company.accountantsAddress ?? []).length ? `<br/>${(company.accountantsAddress ?? []).map(escapeHtml).join("<br/>")}` : ""}</div></div>
      ${bankersBlock}
    </div>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Report of the Director</h2>
    <p>The director is pleased to submit the annual report and the accounts of the company for the period ended ${escapeHtml(endLabel)}.</p>
    <p><strong>1. Principal Activity</strong><br/>The principal activity of the company was to provide ${escapeHtml(company.principalActivity)}.</p>
    <p><strong>2. Results</strong><br/>The results for the year are as disclosed in the attached accounts. No dividends were paid for the year.</p>
    <p><strong>3. Fixed Assets</strong><br/>Movements in fixed assets are set out in note 1.</p>
    <p><strong>4. Events since the end of the year</strong><br/>There have been no events since the balance sheet date which in the opinion of the director needs to be drawn to the shareholders attention.</p>
    <p><strong>5. Directors and Shareholders</strong><br/>The director throughout the year and their interest in the share capital of the company was as follows:</p>
    <p>Directors: ${escapeHtml(company.directors.join(", ") || director)}</p>
    <p>Shareholders</p>
    <table class="fin" style="max-width:70mm">
      <tr><th></th><th class="num">${escapeHtml(y)}</th>${showPrior ? `<th class="num">${escapeHtml(py)}</th>` : ""}</tr>
      <tr><td>${escapeHtml(director)}</td><td class="num">1</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
    </table>
    <p class="small">Ordinary shares of £1 each</p>
    <p><strong>6. Donations</strong><br/>There were no charitable or political contributions during the year.</p>
    <div class="sig">
      <p>By order of the board</p>
      <p>.....................................................</p>
      <p>${escapeHtml(approval)} &nbsp;&nbsp; ${escapeHtml(director)}</p>
    </div>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Statement of Director’s Responsibilities</h2>
    <p>Company law requires the Directors to prepare financial statements for each financial year which give a true and fair view of the state of affairs of the Company and of the Company for that period.</p>
    <p>In preparing those financial statements, the Directors are required to:-</p>
    <ul>
      <li>Select suitable accounting policies and then apply them consistently,</li>
      <li>Make judgements and estimates that are reasonable and prudent,</li>
      <li>State whether applicable accounting standards have been followed, subject to any material departures disclosed and explained in the financial statements: and</li>
      <li>Prepare the financial statements on the going concern basis unless it is inappropriate to presume that the company will continue in business.</li>
    </ul>
    <p>The Directors are responsible for keeping proper accounting records which disclose with reasonable accuracy at any time the financial position of the Company and to enable them to ensure that the financial statements comply with the Companies Act 2006. They are also responsible for safeguarding the assets of the Company and hence for taking reasonable steps for the prevention and detection of fraud and other irregularities.</p>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Accountants' Report to the Directors</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <p>You consider that the company is exempt from an audit for the period ended ${escapeHtml(endLabel)}.</p>
    <p>You have acknowledged, on the balance sheet, your responsibilities for complying with the requirements of the Companies Act 2006 with respect to accounting records and the preparation of accounts. These responsibilities include preparing accounts that give a true and fair view of the state of affairs of the company at the end of the financial period and of its profit or loss for the financial period.</p>
    <p>In accordance with your instructions, we have prepared the accounts which comprise the Profit and Loss Account, the Balance Sheet and the related notes from accounting records of the company and on the basis of information and explanations you have given to us.</p>
    <p>We have not carried out an audit or any other review, and consequently we do not express any opinion on these accounts.</p>
    <div class="sig">
      <p>For and on behalf of ${escapeHtml(accountants)}</p>
      <p>Date: ${escapeHtml(approval)}</p>
    </div>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Balance Sheet as at ${escapeHtml(endLabel)}</h2>
    <table class="fin">
      <thead>
        <tr><th></th><th class="note">Notes</th><th class="num">${escapeHtml(y)}</th>${showPrior ? `<th class="num">${escapeHtml(py)}</th>` : ""}</tr>
      </thead>
      <tbody>
        ${plRow("FIXED ASSETS", draft.balanceSheet.fixedAssetsPence, prior?.balanceSheet?.fixedAssetsPence, "1")}
        <tr><td colspan="${showPrior ? 4 : 3}"><em>CURRENT ASSETS</em></td></tr>
        ${plRow("Stock", null, null)}
        ${plRow("Other debtors", draft.balanceSheet.otherDebtorsPence, prior?.balanceSheet?.otherDebtorsPence, "2")}
        ${plRow("Cash at bank", draft.balanceSheet.cashAtBankPence, prior?.balanceSheet?.cashAtBankPence)}
        ${plRow("CREDITORS - Amounts due within 1 year", draft.balanceSheet.creditorsWithinOneYearPence, prior?.balanceSheet?.creditorsWithinOneYearPence, "3", true)}
        ${plRow("NET CURRENT ASSETS/(LIABILITIES)", draft.balanceSheet.netCurrentAssetsPence, prior?.balanceSheet?.netCurrentAssetsPence)}
        ${plRow("TOTAL ASSETS LESS CURRENT LIABILITIES", draft.balanceSheet.totalNetAssetsPence, prior?.balanceSheet?.totalNetAssetsPence)}
        ${plRow("CREDITORS - Due after 1 year", draft.balanceSheet.creditorsAfterOneYearPence, prior?.balanceSheet?.creditorsAfterOneYearPence, "4", true)}
        ${plRow("Total net assets", draft.balanceSheet.totalNetAssetsPence, prior?.balanceSheet?.totalNetAssetsPence)}
        <tr><td colspan="${showPrior ? 4 : 3}"><em>Represented by</em></td></tr>
        ${plRow("Share capital", draft.balanceSheet.shareCapitalPence, prior?.balanceSheet?.shareCapitalPence, "5")}
        ${plRow("Profit and loss reserve", draft.balanceSheet.profitAndLossReservePence, prior?.balanceSheet?.profitAndLossReservePence, "6")}
      </tbody>
    </table>
    <p class="small" style="margin-top:10mm">The director states that:</p>
    <p class="small">a.) For the period ended ${escapeHtml(endLabel)} the company was entitled to exemption from Audit under section 477 of the Companies Act 2006.</p>
    <p class="small">b.) The members have not required the company to obtain an audit in accordance with section 476 of the Companies Act 2006.</p>
    <p class="small">c.) The director acknowledges their responsibility for complying with the requirements of the Act with respect to accounting records and for the preparation of the accounts.</p>
    <p class="small">d.) These accounts have been prepared in accordance with the provisions applicable to companies subject to the small companies regime.</p>
    <div class="sig">
      <p>The accounts were approved by the director on ${escapeHtml(approval)}.</p>
      <p>--------------------------------------------- &nbsp; Director</p>
      <p>${escapeHtml(director)}</p>
    </div>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Profit and Loss Account</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <table class="fin">
      <thead>
        <tr><th></th><th class="note">Notes</th><th class="num">${escapeHtml(y)}</th>${showPrior ? `<th class="num">${escapeHtml(py)}</th>` : ""}</tr>
      </thead>
      <tbody>
        ${plRow("Turnover", draft.turnoverPence, prior?.turnoverPence, "7")}
        ${plRow("Cost of sales", draft.costOfSalesPence, prior?.costOfSalesPence, undefined, true)}
        ${plRow("GROSS PROFIT", draft.grossProfitPence, prior?.grossProfitPence)}
        ${plRow("Administrative Expenses", draft.adminExpensesPence, prior?.adminExpensesPence, "8", true)}
        ${plRow("Net profit/(Loss) before taxation", draft.profitBeforeTaxPence, prior?.profitBeforeTaxPence)}
        ${plRow("Taxation", draft.taxationPence, prior?.taxationPence, "9", true)}
        ${plRow("Profit / (loss) after Taxation", draft.profitAfterTaxPence, prior?.profitAfterTaxPence)}
        ${plRow("Dividends", draft.dividendsPence, prior?.dividendsPence, "10", true)}
        ${plRow("Profit/(loss) for the year", draft.profitAfterTaxPence, prior?.profitAfterTaxPence)}
        ${plRow("Profit/(loss) bfwd", draft.retainedBroughtForwardPence, prior?.retainedBroughtForwardPence)}
        ${plRow("Retained profit / (loss) carried fwd", draft.retainedCarriedForwardPence, prior?.retainedCarriedForwardPence)}
      </tbody>
    </table>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Notes to the Accounts</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <h3>ACCOUNTING POLICIES</h3>
    <p>The following accounting policies have been used consistently in dealing with items which are considered material in relation to the company’s accounts.</p>
    <p><strong>a) Basis of Accounting</strong><br/>Accounts are prepared on the historical cost basis of accounting.</p>
    <p><strong>b) Depreciation</strong><br/>Depreciation is calculated so as to write off the full cost of tangible fixed assets at the following annual rate: Fixtures, Fittings and Equipment 20% on a reducing balance basis.</p>
    <p><strong>d) Turnover</strong><br/>Turnover represents the takings as ${escapeHtml(company.principalActivity)} and is stated exclusive of value added tax.</p>
    <p><strong>e) Cash Flow Statement</strong><br/>The company has taken advantage of the exemption in Financial Reporting Standard No 1 from producing a cash flow statement on the grounds that it is a small company.</p>
    <div class="subnote">
      <h3>1.) TANGIBLE ASSETS</h3>
      <table class="fin small">
        <tr>
          <th></th>
          <th class="num">Fixtures, Fittings &amp; Equipment</th>
          <th class="num">Motor Vehicle</th>
          <th class="num">Plant &amp; Machinery</th>
          <th class="num">Freehold Premises</th>
          <th class="num">Total</th>
        </tr>
        <tr class="group-head"><td colspan="6">Cost</td></tr>
        <tr>
          <td>As at ${escapeHtml(startLabel)}</td>
          <td class="num">${n1Cell(note1?.fixtures.costBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.costBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.costBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.costBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.costBroughtForwardPence ?? 0)}</td>
        </tr>
        <tr>
          <td>Additions</td>
          <td class="num">${n1Cell(note1?.fixtures.additionsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.additionsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.additionsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.additionsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.additionsPence ?? 0)}</td>
        </tr>
        <tr>
          <td>Disposals</td>
          <td class="num">${n1Cell(note1?.fixtures.disposalsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.disposalsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.disposalsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.disposalsPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.disposalsPence ?? 0)}</td>
        </tr>
        <tr>
          <td>As at ${escapeHtml(endLabel)}</td>
          <td class="num">${n1Cell(note1?.fixtures.costCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.costCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.costCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.costCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.costCarriedForwardPence ?? (draft.balanceSheet.fixedAssetsPence ?? 0))}</td>
        </tr>
        <tr class="group-head"><td colspan="6">Accumulated Depreciation</td></tr>
        <tr>
          <td>As at ${escapeHtml(startLabel)}</td>
          <td class="num">${n1Cell(note1?.fixtures.depBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.depBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.depBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.depBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.depBroughtForwardPence ?? 0)}</td>
        </tr>
        <tr>
          <td>Depreciation for the Year</td>
          <td class="num">${n1Cell(note1?.fixtures.depChargePence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.depChargePence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.depChargePence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.depChargePence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.depChargePence ?? draft.note8.depreciation)}</td>
        </tr>
        <tr>
          <td>As at ${escapeHtml(endLabel)}</td>
          <td class="num">${n1Cell(note1?.fixtures.depCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.depCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.depCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.depCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.depCarriedForwardPence ?? 0)}</td>
        </tr>
        <tr>
          <td>Net Book Value at ${escapeHtml(startLabel)}</td>
          <td class="num">${n1Cell(note1?.fixtures.nbvBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.nbvBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.nbvBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.nbvBroughtForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.nbvBroughtForwardPence ?? 0)}</td>
        </tr>
        <tr>
          <td>Net Book Value at ${escapeHtml(endLabel)}</td>
          <td class="num">${n1Cell(note1?.fixtures.nbvCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.motor.nbvCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.plant.nbvCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.freehold.nbvCarriedForwardPence ?? 0)}</td>
          <td class="num">${n1Cell(note1?.total.nbvCarriedForwardPence ?? (draft.balanceSheet.fixedAssetsPence ?? 0))}</td>
        </tr>
      </table>
    </div>
  </section>

  <section class="page notes-compact">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Notes to the Accounts (continued)</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <div class="subnote">
      <h3>2.) OTHER DEBTORS</h3>
      <table class="fin">
        <tr><th></th><th class="num">${escapeHtml(y)} £</th>${showPrior ? `<th class="num">${escapeHtml(py)} £</th>` : ""}</tr>
        <tr><td>Trade Debtors</td><td class="num">${gbp(note2?.debtors.trade ?? draft.balanceSheet.otherDebtorsPence)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>VAT</td><td class="num">${gbp(note2?.debtors.vat ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>PAYE</td><td class="num">${gbp(note2?.debtors.paye ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Tax Debtors</td><td class="num">${gbp(note2?.debtors.tax ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Unpaid Share Capital</td><td class="num">${gbp(note2?.debtors.unpaid_share_capital ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Other Debtors</td><td class="num">${gbp(note2?.debtors.other ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td><strong>Total</strong></td><td class="num"><strong>${gbp(note2?.debtorsTotalPence ?? draft.balanceSheet.otherDebtorsPence)}</strong></td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
      </table>
    </div>
    <div class="subnote">
      <h3>3.) CREDITORS — due within one year</h3>
      <table class="fin">
        <tr><th></th><th class="num">${escapeHtml(y)} £</th>${showPrior ? `<th class="num">${escapeHtml(py)} £</th>` : ""}</tr>
        <tr><td>Trade Creditors</td><td class="num">${gbp(note2?.creditorsWithin.trade ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Corporation Tax</td><td class="num">${gbp(note2?.creditorsWithin.corporation_tax ?? draft.taxationPence)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Accountancy</td><td class="num">${gbp(note2?.creditorsWithin.accountancy ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Accruals</td><td class="num">${gbp(note2?.creditorsWithin.accruals ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>VAT</td><td class="num">${gbp(note2?.creditorsWithin.vat ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>PAYE</td><td class="num">${gbp(note2?.creditorsWithin.paye ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Bank Overdraft</td><td class="num">${gbp(note2?.creditorsWithin.bank_overdraft ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td>Other Creditors</td><td class="num">${gbp(note2?.creditorsWithin.other ?? 0, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
        <tr><td><strong>Total</strong></td><td class="num"><strong>${gbp(note2?.creditorsWithinTotalPence ?? draft.balanceSheet.creditorsWithinOneYearPence)}</strong></td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
      </table>
    </div>
    <div class="subnote">
      <h3>4.) CREDITORS — due after one year</h3>
      <table class="fin"><tr><th></th><th class="num">${escapeHtml(y)} £</th>${showPrior ? `<th class="num">${escapeHtml(py)} £</th>` : ""}</tr>
      <tr><td>Bank loan</td><td class="num">${gbpOrDash(draft.balanceSheet.creditorsAfterOneYearPence)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr></table>
    </div>
    <div class="subnote">
      <h3>5.) CALLED UP SHARE CAPITAL</h3>
      <table class="fin"><tr><th></th><th class="num">${escapeHtml(y)} £</th>${showPrior ? `<th class="num">${escapeHtml(py)} £</th>` : ""}</tr>
      <tr><td>Authorised / Issued and fully paid</td><td class="num">${gbpOrDash(draft.balanceSheet.shareCapitalPence, true)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr></table>
    </div>
    <div class="subnote">
      <h3>6.) PROFIT AND LOSS ACCOUNT</h3>
      <table class="fin"><tr><th></th><th class="num">${escapeHtml(y)} £</th>${showPrior ? `<th class="num">${escapeHtml(py)} £</th>` : ""}</tr>
      <tr><td>As at start of period</td><td class="num">${gbpOrDash(draft.retainedBroughtForwardPence)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
      <tr><td>Profit/(loss) for the year</td><td class="num">${gbp(draft.profitAfterTaxPence)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr>
      <tr><td>At end of period</td><td class="num">${gbpOrDash(draft.retainedCarriedForwardPence)}</td>${showPrior ? `<td class="num">${EMPTY}</td>` : ""}</tr></table>
    </div>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Notes to the Accounts (continued)</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <h3>7.) TURNOVER</h3>
    <p>Turnover represents takings as ${escapeHtml(company.principalActivity)} and is exclusive of VAT.</p>
    <h3>8.) ADMINISTRATIVE EXPENSES</h3>
    <p class="small">Profit/(Loss) on ordinary activities before taxation is stated after charging:</p>
    <table class="fin">
      <thead>
        <tr><th></th><th class="num">${escapeHtml(y)} £</th>${showPrior ? `<th class="num">${escapeHtml(py)} £</th>` : ""}</tr>
      </thead>
      <tbody>
        ${note8Rows}${customNote8Rows ? `<tr class="group-head"><td colspan="${showPrior ? 3 : 2}">Other</td></tr>${customNote8Rows}` : ""}
        <tr>
          <td><strong>TOTAL EXPENDITURE</strong></td>
          <td class="num"><strong>${gbp(draft.adminExpensesPence)}</strong></td>
          ${showPrior ? `<td class="num"><strong>${prior ? gbp(prior.adminExpensesPence ?? 0) : EMPTY}</strong></td>` : ""}
        </tr>
      </tbody>
    </table>
    <h3 style="margin-top:12mm">9.) TAXATION</h3>
    <p>The Corporation Tax Liability for the Year is ${gbp(draft.taxationPence)}.</p>
    <h3>10.) DIVIDENDS</h3>
    <p>Dividends Paid for the Year: ${gbp(draft.dividendsPence, true)}.</p>
  </section>

  <section class="page">
    <div class="company">${escapeHtml(company.name)}</div>
    <h2 class="section-title">Trial Balance</h2>
    <p class="period-sub">FOR THE PERIOD ${escapeHtml(startLabel.toUpperCase())} TO ${escapeHtml(endLabel.toUpperCase())}</p>
    <table class="fin">
      <thead>
        <tr>
          <th style="text-align:left">Code</th>
          <th style="text-align:left">Account Name</th>
          <th class="num">Debit £</th>
          <th class="num">Credit £</th>
        </tr>
      </thead>
      <tbody>
        ${tb
          .map(
            (r) => `<tr>
          <td>${escapeHtml(r.code)}</td>
          <td>${escapeHtml(r.name)}</td>
          <td class="num">${r.debitPence ? gbp(r.debitPence) : "-"}</td>
          <td class="num">${r.creditPence ? gbp(r.creditPence) : "-"}</td>
        </tr>`,
          )
          .join("")}
        <tr>
          <td colspan="2"><strong>Totals</strong></td>
          <td class="num"><strong>${gbp(tb.reduce((s, r) => s + r.debitPence, 0))}</strong></td>
          <td class="num"><strong>${gbp(tb.reduce((s, r) => s + r.creditPence, 0))}</strong></td>
        </tr>
      </tbody>
    </table>
  </section>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
