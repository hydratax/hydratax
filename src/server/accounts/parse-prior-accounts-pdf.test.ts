import { describe, expect, it } from "vitest";
import { extractComparativesFromAccountsPages } from "@/server/accounts/parse-prior-accounts-pdf";

describe("extractComparativesFromAccountsPages", () => {
  it("extracts exact 2025 Balance Sheet, P&L and Notes from Digitus-format PDF text", () => {
    const pages = [
      `BALANCE SHEET AS AT 28 FEBRUARY 2025
Notes 2025 2024
FIXED ASSETS 1 86 108
CURRENT ASSETS
Other debtors 2 10,757 751
Share capital 100 100
Cash at bank 2,686 2,147
CREDITORS - Amounts due within 1 year 3 (5,226) (2,851)
NET CURRENT ASSETS/(LIABILITIES) 8,316 147
TOTAL ASSETS LESS CURRENT LIABILITIES 8,403 255
CREDITORS - Due after 1 year 4 - -
Total net assets 8,403 255
Represented by
Share capital 5 100 100
Profit and loss reserve 6 8,303 155
8,403 255`,
      `PROFIT AND LOSS ACCOUNT
Notes 2025
Turnover 7 45,000
Cost of sales 0
GROSS PROFIT 45,000
Administrative Expenses 8 (35,000)
Net profit/(Loss) before taxation 10,000
Taxation 9 (1,900)
Profit / (loss) after Taxation 8,100
Dividends 10 -`,
      `NOTES TO THE ACCOUNTS
3.) CREDITORS - due within one year
Corporation Tax 1,900
Other creditors 2,826
Accountancy 500
Total 5,226
8.) ADMINISTRATIVE EXPENSES
Directors Remuneration 12,000
Rent and Rates 6,000
TOTAL EXPENDITURE 35,000`,
    ];

    const out = extractComparativesFromAccountsPages(pages);

    expect(out.fixedAssetsPence).toBe(8600);
    expect(out.otherDebtorsPence).toBe(1085700); // 10,757 + 100 unpaid share capital
    expect(out.cashAtBankPence).toBe(268600);
    expect(out.creditorsWithinOneYearPence).toBe(522600);
    expect(out.creditorsAfterOneYearPence).toBe(0);
    expect(out.shareCapitalPence).toBe(10000);
    expect(out.profitAndLossReservePence).toBe(830300);

    // P&L
    expect(out.turnoverPence).toBe(4500000);
    expect(out.adminExpensesPence).toBe(3500000);
    expect(out.taxationPence).toBe(190000);
    expect(out.dividendsPence).toBe(0);

    // Note 3 reconciles to exact BS total (5,226)
    expect(
      (out.priorCtCreditorPence ?? 0) + (out.priorOtherCreditorsPence ?? 0),
    ).toBe(522600);

    // Note 8 lines extracted
    expect(out.priorNote8?.directors_remuneration).toBe(1200000);
    expect(out.priorNote8?.rent_rates).toBe(600000);

    // Note 1 fallback populated from BS Fixed Assets
    expect(out.priorNote1?.fixtures?.costCfPence).toBe(8600);
  });

  it("handles split-line Profit and loss reserve where note ref 6 is separated from 8,303", () => {
    const pages = [
      `BALANCE SHEET AS AT 28 FEBRUARY 2025
FIXED ASSETS 1 86
CURRENT ASSETS
Other debtors 2 10,757
Share capital 100
Cash at bank 2,686
CREDITORS - Amounts due within 1 year 3
(5,226)
Total net assets 8,403
Represented by
Share capital 5 100
Profit and loss reserve 6
8,303`,
    ];

    const out = extractComparativesFromAccountsPages(pages);
    expect(out.creditorsWithinOneYearPence).toBe(522600);
    expect(out.profitAndLossReservePence).toBe(830300);
  });

  it("extracts Note 8 lines from continuation pages without a repeated Notes header", () => {
    const pages = [
      `NOTES TO THE ACCOUNTS
1.) TANGIBLE ASSETS
Net book value at period end 86`,
      `management service provider and is exclusive of VAT.
8.) ADMINISTRATIVE EXPENSES
2025 2024
£ £
Directors, Employees and Subcontractor Costs
Directors Remuneration 12,500 4,900
Legal and Professional Costs
Accountancy and Audit 500 -
Consultancy 1,700 -
Legal and Professional Charges 2,873 78
Property Costs
Rent and Rates 4,613 -
General Administrative Expenses
Advertising and Promotions 511 90
Bank, Credit card and Other Financial Charges 85 6
Depreciation 22 27
Insurance 182 74
Travel and Subsistence 1,021 1,054`,
    ];

    const out = extractComparativesFromAccountsPages(pages);
    expect(out.priorNote8?.directors_remuneration).toBe(1250000);
    expect(out.priorNote8?.accountancy).toBe(50000);
    expect(out.priorNote8?.consultancy).toBe(170000);
    expect(out.priorNote8?.legal_professional).toBe(287300);
    expect(out.priorNote8?.rent_rates).toBe(461300);
    expect(out.priorNote8?.advertising).toBe(51100);
    expect(out.priorNote8?.bank_charges).toBe(8500);
    expect(out.priorNote8?.depreciation).toBe(2200);
    expect(out.priorNote8?.insurance).toBe(18200);
    expect(out.priorNote8?.travel).toBe(102100);
  });

  it("extracts full Balance Sheet, Note 1, Note 2, two-line Note 3 Creditors & Note 8 even with Index and Director's Report pages", () => {
    const pages = [
      `COMPANY NUMBER: 14633422\nHYDRA CONSULTANCY SERVICES LTD\nFINANCIAL STATEMENTS\nFOR THE PERIOD ENDED 28 FEBRUARY 2025`,
      `INDEX TO THE FINANCIAL STATEMENTS\nCONTENTS\nBalance Sheet 5\nProfit and Loss Account 6\nNotes to the Accounts 7-9`,
      `COMPANY INFORMATION\nDirector: Zahra Haideri`,
      `REPORT OF THE DIRECTOR\n3. Fixed Assets\nMovements in fixed assets are set out in note 1.\n4. Events since the end of the year\nThere have been no events since the balance sheet date which need attention.`,
      `STATEMENT OF DIRECTOR'S RESPONSIBILITIES`,
      `ACCOUNTANTS' REPORT TO THE DIRECTORS\nYou have acknowledged, on the balance sheet, your responsibilities.`,
      `BALANCE SHEET AS AT 28 FEBRUARY 2025
Notes 2025 2024
FIXED ASSETS 1 86 108
CURRENT ASSETS
Other debtors 2 10,757 751
Share capital 100 100
Cash at bank 2,686 2,147
CREDITORS - Amounts due within 1 year 3 (5,226) (2,851)
NET CURRENT ASSETS/(LIABILITIES) 8,317 147
TOTAL ASSETS LESS CURRENT LIABILITIES 8,403 255
CREDITORS - Due after 1 year 4 - -
Total net assets 8,403 255
Represented by
Share capital 5 100 100
Profit and loss reserve 6 8,303 155
8,403 255`,
      `PROFIT AND LOSS ACCOUNT
FOR THE PERIOD ENDED 28 FEBRUARY 2025
Notes 2025 2024
Turnover 7 64,227 20,077
Cost of sales (16,553) -
GROSS PROFIT 47,674 20,077
Administrative Expenses 8 (22,800) (19,886)
Net profit/(Loss) before taxation 24,874 191
Taxation 9 (4,726) (36)
Profit / (loss) after Taxation 20,148 155
Dividends 10 (12,000) -`,
      `NOTES TO THE ACCOUNTS
ACCOUNTING POLICIES
b) Depreciation
Fixtures, Fittings and Equipment 20% on a reducing balance basis
1. TANGIBLE ASSETS
Fixtures, Fittings & Equipment Motor Vehicle Plant & Machinery Freehold Premises Total
Cost:
As at 01 March 2024 135 - - - 135
As at 28 February 2025 135 - - - 135
Accumulated Depreciation
As at 01 March 2024 27 - - - 27
Depreciation for the Year 22 - - - 22
As at 28 February 2025 49 - - - 49`,
      `NOTES TO THE ACCOUNTS
2.) OTHER DEBTOR
2025
£
Trade Debtors 10,757
Unpaid Share Capital 100
10,857
3.) CREDITORS
Due within one year
2025
£
Corporation Tax (4,726)
Accountancy (500)
(5,226)
5.) CALLED UP SHARE CAPITAL
2025
Issued and Fully paid 100`,
      `NOTES TO THE ACCOUNTS
8.) ADMINISTRATIVE EXPENSES
2025 2024
Directors Remuneration 12,500 4,900
Accountancy and Audit 500 -
Depreciation 22 27
TOTAL EXPENDITURE 22,800 19,886`,
    ];

    const out = extractComparativesFromAccountsPages(pages);

    // Every single Balance Sheet figure picked up in one go
    expect(out.fixedAssetsPence).toBe(8600);
    expect(out.otherDebtorsPence).toBe(1085700);
    expect(out.cashAtBankPence).toBe(268600);
    expect(out.creditorsWithinOneYearPence).toBe(522600);
    expect(out.creditorsAfterOneYearPence).toBe(0);
    expect(out.shareCapitalPence).toBe(10000);
    expect(out.profitAndLossReservePence).toBe(830300);

    // Note 1 linked to Fixed Assets
    expect(out.priorNote1?.fixtures).toEqual({ costCfPence: 13500, depCfPence: 4900 });

    // Two-line Note 3 Creditors picked up and reconciled
    expect(out.priorCtCreditorPence).toBe(472600);
    expect(out.priorOtherCreditorsPence).toBe(50000);

    // Note 8 Depreciation NOT double-counted
    expect(out.priorNote8?.depreciation).toBe(2200);
    expect(out.priorNote8?.directors_remuneration).toBe(1250000);
  });
});
