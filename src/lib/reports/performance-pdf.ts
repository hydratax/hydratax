import type {
  PracticeActivityEvent,
  PracticeActivityKind,
} from "@/server/analytics/practice-metrics";

export type PdfDeskSummary = {
  id: string;
  label: string;
  done: number;
  drafted: number;
  left: number;
  accounts?: Array<{
    name: string;
    status: "done" | "drafted" | "left";
    statusLabel: string;
  }>;
};

export type PdfTimeBucket = {
  label: string;
  taxFiled: number;
  payrollOps: number;
  drafts: number;
  clientComms: number;
  score: number;
};

export type PdfSummaryCounts = {
  sa_submitted: number;
  sa_drafted: number;
  ct_submitted: number;
  ct_drafted: number;
  vat_submitted: number;
  vat_drafted: number;
  payroll_run: number;
  payroll_draft: number;
  employee_added: number;
  confirmation_statement: number;
  company_formed: number;
  letter: number;
  invoice: number;
  invoicePence: number;
  email: number;
  bank_book: number;
  document_upload: number;
  task_done: number;
  client_onboard: number;
  other: number;
  score: number;
  totalActions: number;
};

export type PerformancePdfInput = {
  practiceName: string;
  targetName: string;
  targetRole: string;
  periodLabel: string;
  periodDescription: string;
  efficiencyDeltaPct: number;
  clientsTouched: number;
  summary: PdfSummaryCounts;
  buckets: PdfTimeBucket[];
  desks: PdfDeskSummary[];
  events: PracticeActivityEvent[];
  memberNameById: Map<string, string>;
};

const KIND_META: Record<
  PracticeActivityKind,
  { label: string; r: number; g: number; b: number }
> = {
  sa_submitted: { label: "SA Filed", r: 0.06, g: 0.46, b: 0.43 },
  sa_drafted: { label: "SA Draft", r: 0.08, g: 0.62, b: 0.56 },
  ct_submitted: { label: "CT600 Filed", r: 0.02, g: 0.37, b: 0.58 },
  ct_drafted: { label: "CT/Accts Draft", r: 0.14, g: 0.52, b: 0.76 },
  vat_submitted: { label: "VAT Filed", r: 0.31, g: 0.27, b: 0.9 },
  vat_drafted: { label: "VAT Draft", r: 0.49, g: 0.42, b: 0.95 },
  payroll_run: { label: "Payroll Run", r: 0.02, g: 0.59, b: 0.41 },
  payroll_draft: { label: "Payroll Draft", r: 0.2, g: 0.7, b: 0.5 },
  employee_added: { label: "Employee", r: 0.85, g: 0.47, b: 0.02 },
  confirmation_statement: { label: "CS01 Filed", r: 0.43, g: 0.16, b: 0.85 },
  company_formed: { label: "Co. Formed", r: 0.88, g: 0.11, b: 0.28 },
  letter: { label: "Letter", r: 0.58, g: 0.2, b: 0.92 },
  invoice: { label: "Invoice", r: 0.01, g: 0.52, b: 0.78 },
  email: { label: "Email Sent", r: 0.05, g: 0.58, b: 0.53 },
  bank_book: { label: "Bank / Books", r: 0.75, g: 0.38, b: 0.05 },
  document_upload: { label: "Document", r: 0.3, g: 0.38, b: 0.48 },
  task_done: { label: "Task Done", r: 0.2, g: 0.25, b: 0.33 },
  client_onboard: { label: "Client Added", r: 0.08, g: 0.45, b: 0.52 },
  other: { label: "Activity", r: 0.39, g: 0.45, b: 0.55 },
};

function clean(val: string | number | null | undefined): string {
  return String(val ?? "")
    .replace(/[^\x20-\x7E£]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(val: string, maxChars: number): string {
  const s = clean(val);
  return s.length > maxChars ? `${s.slice(0, maxChars - 1)}...` : s;
}

function fmtMoney(pence: number): string {
  if (pence <= 0) return "£0";
  return `£${(pence / 100).toLocaleString("en-GB", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export async function generatePerformancePdfBytes(
  input: PerformancePdfInput,
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 36;
  const contentW = pageW - margin * 2;

  const tealDark = rgb(0.05, 0.35, 0.33);
  const teal = rgb(0.06, 0.46, 0.43);
  const tealBright = rgb(0.08, 0.72, 0.65);
  const amber = rgb(0.92, 0.6, 0.06);
  const violet = rgb(0.49, 0.23, 0.93);
  const sky = rgb(0.01, 0.52, 0.78);
  const emerald = rgb(0.02, 0.59, 0.41);
  const rose = rgb(0.88, 0.11, 0.28);
  const ink = rgb(0.06, 0.09, 0.16);
  const slate = rgb(0.39, 0.45, 0.55);
  const border = rgb(0.86, 0.9, 0.93);
  const surface = rgb(0.97, 0.985, 0.985);
  const zebra = rgb(0.975, 0.985, 0.99);
  const white = rgb(1, 1, 1);

  const pages: Array<ReturnType<typeof pdf.addPage>> = [];
  let page = pdf.addPage([pageW, pageH]);
  pages.push(page);
  let y = pageH;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 32) {
      page = pdf.addPage([pageW, pageH]);
      pages.push(page);
      y = pageH - margin;
      return true;
    }
    return false;
  };

  // =========================================================================
  // 1. EXECUTIVE HEADER BANNER
  // =========================================================================
  const bannerH = 90;
  page.drawRectangle({
    x: 0,
    y: pageH - bannerH,
    width: pageW,
    height: bannerH,
    color: tealDark,
  });
  page.drawRectangle({
    x: 0,
    y: pageH - bannerH,
    width: pageW,
    height: 3.5,
    color: tealBright,
  });

  page.drawText("HYDRATAX · EXECUTIVE MEMBER PERFORMANCE REPORT", {
    x: margin,
    y: pageH - 25,
    size: 8.5,
    font: fontBold,
    color: rgb(0.6, 0.96, 0.89),
  });
  page.drawText(clip(input.targetName, 36), {
    x: margin,
    y: pageH - 50,
    size: 20,
    font: fontBold,
    color: white,
  });
  page.drawText(
    clean(`${input.targetRole}  |  ${input.periodLabel} (${input.periodDescription})`),
    {
      x: margin,
      y: pageH - 70,
      size: 9,
      font,
      color: rgb(0.82, 0.95, 0.93),
    },
  );

  const pName = clip(input.practiceName, 34);
  page.drawText(pName, {
    x: pageW - margin - fontBold.widthOfTextAtSize(pName, 10.5),
    y: pageH - 35,
    size: 10.5,
    font: fontBold,
    color: white,
  });
  const genText = clean(
    `Generated ${new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })}`,
  );
  page.drawText(genText, {
    x: pageW - margin - font.widthOfTextAtSize(genText, 8.5),
    y: pageH - 51,
    size: 8.5,
    font,
    color: rgb(0.75, 0.92, 0.9),
  });
  const totalTxt = clean(
    `${input.summary.totalActions} logged actions · ${input.clientsTouched} clients`,
  );
  page.drawText(totalTxt, {
    x: pageW - margin - fontBold.widthOfTextAtSize(totalTxt, 8.5),
    y: pageH - 67,
    size: 8.5,
    font: fontBold,
    color: rgb(0.6, 0.96, 0.89),
  });

  y = pageH - bannerH - 16;

  // =========================================================================
  // 2. EXHAUSTIVE KPI STRIP (2 ROWS x 4 ACCENTED CARDS)
  // =========================================================================
  const s = input.summary;
  const effStr =
    input.efficiencyDeltaPct > 0
      ? `+${input.efficiencyDeltaPct}% vs prior half`
      : input.efficiencyDeltaPct < 0
        ? `${input.efficiencyDeltaPct}% vs prior half`
        : "Steady pace";

  const kpiCards = [
    {
      label: "SELF ASSESSMENT",
      value: `${s.sa_submitted} filed`,
      sub: `${s.sa_drafted} SA100 / SA800 drafted`,
      accent: teal,
    },
    {
      label: "COMPANY & CT600",
      value: `${s.ct_submitted} filed`,
      sub: `${s.ct_drafted} accounts & CT drafted`,
      accent: sky,
    },
    {
      label: "MTD VAT RETURNS",
      value: `${s.vat_submitted} filed`,
      sub: `${s.vat_drafted} VAT returns drafted`,
      accent: violet,
    },
    {
      label: "PAYROLL & HR",
      value: `${s.payroll_run} runs`,
      sub: `${s.employee_added} employees · ${s.payroll_draft} drafts`,
      accent: emerald,
    },
    {
      label: "COMPANIES HOUSE",
      value: `${s.confirmation_statement} CS01`,
      sub: `${s.company_formed} companies formed`,
      accent: rose,
    },
    {
      label: "LETTERS & BILLING",
      value: `${s.invoice} inv (${fmtMoney(s.invoicePence)})`,
      sub: `${s.letter} letters · ${s.email} emails`,
      accent: amber,
    },
    {
      label: "BOOKS & DOCUMENTS",
      value: `${s.bank_book} books`,
      sub: `${s.document_upload} docs · ${s.task_done} tasks`,
      accent: tealBright,
    },
    {
      label: "OUTPUT SCORE",
      value: `${s.score} pts`,
      sub: `${effStr} · ${s.client_onboard} onboarded`,
      accent: ink,
    },
  ];

  const kpiGap = 8;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 52;
  for (let i = 0; i < kpiCards.length; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const cx = margin + col * (kpiW + kpiGap);
    const cy = y - row * (kpiH + 8) - kpiH;
    page.drawRectangle({
      x: cx,
      y: cy,
      width: kpiW,
      height: kpiH,
      color: surface,
      borderColor: border,
      borderWidth: 0.7,
    });
    page.drawRectangle({
      x: cx,
      y: cy + kpiH - 3,
      width: kpiW,
      height: 3,
      color: kpiCards[i].accent,
    });
    page.drawText(kpiCards[i].label, {
      x: cx + 8,
      y: cy + kpiH - 14,
      size: 6.6,
      font: fontBold,
      color: slate,
    });
    page.drawText(clip(kpiCards[i].value, 18), {
      x: cx + 8,
      y: cy + 19,
      size: 12.5,
      font: fontBold,
      color: ink,
    });
    page.drawText(clip(kpiCards[i].sub, 25), {
      x: cx + 8,
      y: cy + 7,
      size: 6.6,
      font,
      color: slate,
    });
  }
  y -= kpiH * 2 + 22;

  // =========================================================================
  // 3. GRAPHICAL CHARTS: PERIOD BAR CHART + EXHAUSTIVE OUTPUT MIX BARS
  // =========================================================================
  const chartSectionH = 210;
  ensureSpace(chartSectionH + 12);

  const leftCardW = contentW * 0.54;
  const rightCardW = contentW - leftCardW - 12;
  const cardTopY = y;
  const cardBottomY = y - chartSectionH;

  // --- LEFT CARD: Period Grouped Bar Chart ---
  page.drawRectangle({
    x: margin,
    y: cardBottomY,
    width: leftCardW,
    height: chartSectionH,
    color: white,
    borderColor: border,
    borderWidth: 0.8,
  });
  page.drawText(clean(`ACTIVITY TREND · ${input.periodLabel.toUpperCase()}`), {
    x: margin + 10,
    y: cardTopY - 16,
    size: 8.2,
    font: fontBold,
    color: teal,
  });

  const legItems = [
    { label: "Tax/CH", col: teal },
    { label: "Payroll", col: emerald },
    { label: "Drafts", col: amber },
    { label: "Comms", col: violet },
  ];
  let lx = margin + leftCardW - 10;
  for (let i = legItems.length - 1; i >= 0; i--) {
    const tw = font.widthOfTextAtSize(legItems[i].label, 6.5);
    lx -= tw;
    page.drawText(legItems[i].label, {
      x: lx,
      y: cardTopY - 15.5,
      size: 6.5,
      font,
      color: slate,
    });
    lx -= 8;
    page.drawRectangle({
      x: lx,
      y: cardTopY - 16.5,
      width: 5.5,
      height: 5.5,
      color: legItems[i].col,
    });
    lx -= 6;
  }

  const plotX = margin + 26;
  const plotY = cardBottomY + 26;
  const plotW = leftCardW - 36;
  const plotH = chartSectionH - 56;

  const displayBuckets = input.buckets.slice(-12);
  const maxB = Math.max(
    4,
    ...displayBuckets.flatMap((b) => [
      b.taxFiled,
      b.payrollOps,
      b.drafts,
      b.clientComms,
    ]),
  );
  const yCeil = Math.ceil(maxB / 4) * 4;

  for (let t = 0; t <= 4; t++) {
    const val = (yCeil / 4) * t;
    const gy = plotY + (t / 4) * plotH;
    page.drawLine({
      start: { x: plotX, y: gy },
      end: { x: plotX + plotW, y: gy },
      thickness: t === 0 ? 0.8 : 0.4,
      color: t === 0 ? rgb(0.76, 0.82, 0.86) : rgb(0.9, 0.93, 0.95),
    });
    const lbl = String(Math.round(val));
    page.drawText(lbl, {
      x: plotX - 5 - font.widthOfTextAtSize(lbl, 6.6),
      y: gy - 2.5,
      size: 6.6,
      font,
      color: slate,
    });
  }

  const slotW = plotW / Math.max(1, displayBuckets.length);
  const bW = Math.max(2.6, Math.min(5.5, (slotW * 0.78) / 4));
  displayBuckets.forEach((bk, idx) => {
    const sx = plotX + idx * slotW;
    const groupW = bW * 4 + 3;
    const gx = sx + (slotW - groupW) / 2;
    const vals = [
      { v: bk.taxFiled, col: teal },
      { v: bk.payrollOps, col: emerald },
      { v: bk.drafts, col: amber },
      { v: bk.clientComms, col: violet },
    ];
    vals.forEach((item, sIdx) => {
      const h = item.v > 0 ? Math.max(3, (item.v / yCeil) * plotH) : 1.5;
      page.drawRectangle({
        x: gx + sIdx * (bW + 1),
        y: plotY,
        width: bW,
        height: h,
        color: item.v > 0 ? item.col : rgb(0.91, 0.93, 0.95),
      });
    });

    if (
      displayBuckets.length <= 8 ||
      idx % 2 === 0 ||
      idx === displayBuckets.length - 1
    ) {
      const xLbl = clip(bk.label, 7);
      const tw = font.widthOfTextAtSize(xLbl, 6.4);
      page.drawText(xLbl, {
        x: sx + slotW / 2 - tw / 2,
        y: plotY - 12,
        size: 6.4,
        font,
        color: slate,
      });
    }
  });

  // --- RIGHT CARD: Exhaustive 12-Line Activity Mix Bar Chart ---
  const rightX = margin + leftCardW + 12;
  page.drawRectangle({
    x: rightX,
    y: cardBottomY,
    width: rightCardW,
    height: chartSectionH,
    color: white,
    borderColor: border,
    borderWidth: 0.8,
  });
  page.drawText("EXHAUSTIVE OUTPUT MIX", {
    x: rightX + 10,
    y: cardTopY - 16,
    size: 8.2,
    font: fontBold,
    color: teal,
  });

  const mixRows = [
    { label: "SA Returns (F/D)", v: s.sa_submitted + s.sa_drafted, detail: `${s.sa_submitted}/${s.sa_drafted}`, col: teal },
    { label: "CT600/Accts (F/D)", v: s.ct_submitted + s.ct_drafted, detail: `${s.ct_submitted}/${s.ct_drafted}`, col: sky },
    { label: "MTD VAT (F/D)", v: s.vat_submitted + s.vat_drafted, detail: `${s.vat_submitted}/${s.vat_drafted}`, col: violet },
    { label: "Payroll Runs / RTI", v: s.payroll_run, detail: String(s.payroll_run), col: emerald },
    { label: "Employees Added", v: s.employee_added, detail: String(s.employee_added), col: amber },
    { label: "CS01 / Co. Formed", v: s.confirmation_statement + s.company_formed, detail: `${s.confirmation_statement}/${s.company_formed}`, col: rose },
    { label: "Letters Drafted", v: s.letter, detail: String(s.letter), col: violet },
    { label: "Invoices Sent", v: s.invoice, detail: String(s.invoice), col: sky },
    { label: "Emails & Packs", v: s.email, detail: String(s.email), col: emerald },
    { label: "Bank & Books", v: s.bank_book, detail: String(s.bank_book), col: amber },
    { label: "Docs Uploaded", v: s.document_upload, detail: String(s.document_upload), col: slate },
    { label: "Tasks & Clients", v: s.task_done + s.client_onboard, detail: `${s.task_done}/${s.client_onboard}`, col: ink },
  ];
  const maxMix = Math.max(1, ...mixRows.map((r) => r.v));
  let my = cardTopY - 31;
  const barTrackX = rightX + 94;
  const barTrackW = rightCardW - 134;
  for (const row of mixRows) {
    page.drawText(row.label, {
      x: rightX + 10,
      y: my,
      size: 6.9,
      font,
      color: ink,
    });
    page.drawRectangle({
      x: barTrackX,
      y: my + 0.5,
      width: barTrackW,
      height: 5.5,
      color: rgb(0.92, 0.94, 0.96),
    });
    if (row.v > 0) {
      page.drawRectangle({
        x: barTrackX,
        y: my + 0.5,
        width: Math.max(3, (row.v / maxMix) * barTrackW),
        height: 5.5,
        color: row.col,
      });
    }
    page.drawText(row.detail, {
      x: rightX + rightCardW - 10 - fontBold.widthOfTextAtSize(row.detail, 7),
      y: my,
      size: 7,
      font: fontBold,
      color: ink,
    });
    my -= 14.5;
  }

  y = cardBottomY - 14;

  // =========================================================================
  // 4. DESK PROGRESS & COMPLETED/DRAFTED ACCOUNTS
  // =========================================================================
  if (input.desks.length > 0) {
    const deskBlockH = 30 + input.desks.length * 22;
    ensureSpace(deskBlockH + 10);

    page.drawRectangle({
      x: margin,
      y: y - deskBlockH,
      width: contentW,
      height: deskBlockH,
      color: white,
      borderColor: border,
      borderWidth: 0.8,
    });
    page.drawText("DESK PROGRESS & ACCOUNTS STATUS", {
      x: margin + 12,
      y: y - 16,
      size: 8.2,
      font: fontBold,
      color: teal,
    });

    let dy = y - 34;
    const dTrackX = margin + 148;
    const dTrackW = contentW - 292;
    for (const d of input.desks) {
      const tot = d.done + d.drafted + d.left;
      const pDone = tot > 0 ? d.done / tot : 0;
      const pDraft = tot > 0 ? d.drafted / tot : 0;
      const actPct = tot > 0 ? Math.round(((d.done + d.drafted) / tot) * 100) : 0;

      page.drawText(clip(d.label, 26), {
        x: margin + 12,
        y: dy,
        size: 7.8,
        font: fontBold,
        color: ink,
      });

      page.drawRectangle({
        x: dTrackX,
        y: dy + 0.5,
        width: dTrackW,
        height: 7.5,
        color: rgb(0.9, 0.92, 0.95),
      });
      if (pDone > 0) {
        page.drawRectangle({
          x: dTrackX,
          y: dy + 0.5,
          width: dTrackW * pDone,
          height: 7.5,
          color: teal,
        });
      }
      if (pDraft > 0) {
        page.drawRectangle({
          x: dTrackX + dTrackW * pDone,
          y: dy + 0.5,
          width: dTrackW * pDraft,
          height: 7.5,
          color: amber,
        });
      }

      const statStr = clean(
        `${d.done} done · ${d.drafted} drafted · ${d.left} left (${actPct}%)`,
      );
      page.drawText(statStr, {
        x: margin + contentW - 12 - font.widthOfTextAtSize(statStr, 7.3),
        y: dy + 0.5,
        size: 7.3,
        font,
        color: slate,
      });
      dy -= 21;
    }

    y -= deskBlockH + 12;

    const activeAccounts = input.desks.flatMap((d) =>
      (d.accounts ?? [])
        .filter((a) => a.status === "done" || a.status === "drafted")
        .map((a) => ({ desk: d.label, ...a })),
    );
    if (activeAccounts.length > 0) {
      const shown = activeAccounts.slice(0, 14);
      const rowsNeeded = Math.ceil(shown.length / 2);
      const accBoxH = 28 + rowsNeeded * 15;
      ensureSpace(accBoxH + 10);

      page.drawRectangle({
        x: margin,
        y: y - accBoxH,
        width: contentW,
        height: accBoxH,
        color: surface,
        borderColor: border,
        borderWidth: 0.75,
      });
      page.drawText(
        `COMPLETED & DRAFTED ACCOUNTS (${activeAccounts.length} ACTIVE)`,
        {
          x: margin + 12,
          y: y - 15,
          size: 8.2,
          font: fontBold,
          color: teal,
        },
      );

      const halfW = (contentW - 24) / 2;
      shown.forEach((acc, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const ax = margin + 12 + col * halfW;
        const ay = y - 32 - row * 15;
        const pillCol = acc.status === "done" ? teal : amber;
        page.drawRectangle({
          x: ax,
          y: ay - 1,
          width: 40,
          height: 10.5,
          color: pillCol,
        });
        const badgeTxt = acc.status === "done" ? "DONE" : "DRAFT";
        page.drawText(badgeTxt, {
          x: ax + 20 - fontBold.widthOfTextAtSize(badgeTxt, 6) / 2,
          y: ay + 2,
          size: 6,
          font: fontBold,
          color: white,
        });
        page.drawText(clip(`${acc.name} (${acc.desk.split(" ")[0]})`, 34), {
          x: ax + 46,
          y: ay + 1.5,
          size: 7.4,
          font,
          color: ink,
        });
      });

      y -= accBoxH + 14;
    }
  }

  // =========================================================================
  // 5. COMPLETE REGISTERED ACTIVITY & TASKS LOG
  // =========================================================================
  const drawLogHeader = () => {
    page.drawText(
      `COMPLETE REGISTERED ACTIVITY & TASKS LOG (${input.events.length} ENTRIES)`,
      {
        x: margin,
        y,
        size: 8.8,
        font: fontBold,
        color: teal,
      },
    );
    y -= 13;
    page.drawRectangle({
      x: margin,
      y: y - 5,
      width: contentW,
      height: 17,
      color: tealDark,
    });
    page.drawText("DATE", { x: margin + 6, y, size: 7.2, font: fontBold, color: white });
    page.drawText("MEMBER", { x: margin + 72, y, size: 7.2, font: fontBold, color: white });
    page.drawText("CLIENT", { x: margin + 142, y, size: 7.2, font: fontBold, color: white });
    page.drawText("CATEGORY", { x: margin + 234, y, size: 7.2, font: fontBold, color: white });
    page.drawText("TASK / ACTIVITY DETAIL", { x: margin + 314, y, size: 7.2, font: fontBold, color: white });
    y -= 17;
  };

  ensureSpace(56);
  drawLogHeader();

  if (input.events.length === 0) {
    page.drawRectangle({
      x: margin,
      y: y - 24,
      width: contentW,
      height: 30,
      color: surface,
      borderColor: border,
      borderWidth: 0.6,
    });
    page.drawText(
      "No activities were logged for this member in the selected timeframe.",
      {
        x: margin + 12,
        y: y - 12,
        size: 8.5,
        font,
        color: slate,
      },
    );
  } else {
    input.events.forEach((ev, idx) => {
      const flipped = ensureSpace(17);
      if (flipped) drawLogHeader();
      if (idx % 2 === 1) {
        page.drawRectangle({
          x: margin,
          y: y - 4,
          width: contentW,
          height: 15.5,
          color: zebra,
        });
      }

      const d = new Date(ev.at);
      const dtStr = Number.isNaN(d.getTime())
        ? ev.at.slice(0, 10)
        : d.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "2-digit",
          });
      const mName = ev.actorId
        ? input.memberNameById.get(ev.actorId) ?? "Practice"
        : "Practice";
      const meta = KIND_META[ev.kind] ?? KIND_META.other;

      page.drawText(clean(dtStr), { x: margin + 6, y, size: 7.4, font, color: ink });
      page.drawText(clip(mName, 13), { x: margin + 72, y, size: 7.4, font: fontBold, color: ink });
      page.drawText(clip(ev.clientName ?? "-", 18), { x: margin + 142, y, size: 7.4, font, color: slate });

      page.drawRectangle({
        x: margin + 232,
        y: y - 2,
        width: 74,
        height: 11,
        color: rgb(meta.r, meta.g, meta.b),
      });
      const catLbl = clip(meta.label, 14);
      page.drawText(catLbl, {
        x: margin + 269 - fontBold.widthOfTextAtSize(catLbl, 6.2) / 2,
        y: y + 1,
        size: 6.2,
        font: fontBold,
        color: white,
      });

      const amtSuffix =
        typeof ev.amountPence === "number" && ev.amountPence > 0
          ? ` (${fmtMoney(ev.amountPence)})`
          : "";
      page.drawText(clip(`${ev.summary}${amtSuffix}`, 44), {
        x: margin + 314,
        y,
        size: 7.4,
        font,
        color: ink,
      });

      y -= 15.5;
      page.drawLine({
        start: { x: margin, y: y + 11 },
        end: { x: margin + contentW, y: y + 11 },
        thickness: 0.35,
        color: border,
      });
    });
  }

  // =========================================================================
  // 6. EXECUTIVE FOOTER ON EVERY PAGE
  // =========================================================================
  const totalPages = pages.length;
  pages.forEach((pg, i) => {
    pg.drawLine({
      start: { x: margin, y: 26 },
      end: { x: pageW - margin, y: 26 },
      thickness: 0.5,
      color: border,
    });
    pg.drawText(
      clip(
        `HydraTax · Confidential Practice Performance Report · ${input.practiceName}`,
        78,
      ),
      { x: margin, y: 14, size: 7, font, color: slate },
    );
    const pNum = `Page ${i + 1} of ${totalPages}`;
    pg.drawText(pNum, {
      x: pageW - margin - fontBold.widthOfTextAtSize(pNum, 7),
      y: 14,
      size: 7,
      font: fontBold,
      color: slate,
    });
  });

  return pdf.save();
}
