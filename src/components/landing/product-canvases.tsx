"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type ModuleId =
  | "overview"
  | "sa"
  | "bank"
  | "ct"
  | "vat"
  | "payroll"
  | "ch";

const MODULES: { id: ModuleId; label: string }[] = [
  { id: "overview", label: "Practice Overview" },
  { id: "sa", label: "Self Assessment" },
  { id: "bank", label: "Bank Books" },
  { id: "ct", label: "Accounts & CT600" },
  { id: "vat", label: "MTD VAT" },
  { id: "payroll", label: "PAYE Payroll" },
  { id: "ch", label: "Companies House" },
];

function ActionButton({
  children,
  pressed,
  done,
}: {
  children: React.ReactNode;
  pressed: boolean;
  done?: boolean;
}) {
  return (
    <span
      data-demo-target="1"
      style={{
        backgroundColor: done ? "#ecfdf5" : "#0f766e",
        color: done ? "#065f46" : "#ffffff",
        border: done ? "1px solid #a7f3d0" : "1px solid #0f766e",
        transform: pressed ? "scale(0.95)" : "scale(1)",
        transition: "transform 160ms ease, background-color 220ms ease",
      }}
      className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold shadow-sm"
    >
      {children}
    </span>
  );
}

function StatusPill({ done, label }: { done: boolean; label: string }) {
  return (
    <span
      style={
        done
          ? {
              backgroundColor: "#dcfce7",
              color: "#14532d",
              border: "1px solid #86efac",
            }
          : {
              backgroundColor: "#f1f5f9",
              color: "#475569",
              border: "1px solid #cbd5e1",
            }
      }
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition"
    >
      <span
        style={{ backgroundColor: done ? "#16a34a" : "#94a3b8" }}
        className="h-1.5 w-1.5 rounded-full"
      />
      {label}
    </span>
  );
}

function OverviewScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sea">
            Practice overview
          </p>
          <h3 className="display text-2xl text-ink">Nair &amp; Co Accountants</h3>
        </div>
        <div className="inline-flex rounded-full border border-line bg-white p-0.5 text-xs">
          <span
            style={
              !clicked
                ? { backgroundColor: "#0f766e", color: "#ffffff" }
                : { color: "#475569" }
            }
            className="rounded-full px-3 py-1 font-semibold transition"
          >
            Standard view
          </span>
          <span
            data-demo-target="1"
            style={{
              backgroundColor: clicked ? "#0f766e" : "transparent",
              color: clicked ? "#ffffff" : "#475569",
              transform: pressing ? "scale(0.95)" : "scale(1)",
              transition: "all 180ms ease",
            }}
            className="rounded-full px-3 py-1 font-semibold"
          >
            Visual live view
          </span>
        </div>
      </div>

      {clicked ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            alignItems: "center",
            gap: "20px",
          }}
          className="flex-1"
        >
          <div className="flex flex-col items-center">
            <div className="relative flex h-36 w-36 items-center justify-center">
              <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r="60"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="18"
                />
                <circle
                  cx="80"
                  cy="80"
                  r="60"
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="18"
                  strokeDasharray="219 377"
                  strokeDashoffset="0"
                />
                <circle
                  cx="80"
                  cy="80"
                  r="60"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="18"
                  strokeDasharray="99 377"
                  strokeDashoffset="-219"
                />
              </svg>
              <div className="absolute text-center">
                <p className="display text-2xl font-bold text-ink">72</p>
                <p className="text-[10px] font-semibold text-ink-soft">
                  Total filings
                </p>
              </div>
            </div>
            <div className="mt-2 flex gap-3 text-[11px] text-ink-soft">
              <span className="inline-flex items-center gap-1">
                <span
                  style={{ backgroundColor: "#0f766e" }}
                  className="h-2 w-2 rounded-full"
                />
                42 done
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  style={{ backgroundColor: "#f59e0b" }}
                  className="h-2 w-2 rounded-full"
                />
                19 drafted
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  style={{ backgroundColor: "#cbd5e1" }}
                  className="h-2 w-2 rounded-full"
                />
                11 left
              </span>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-line bg-sand/20 p-4">
            {[
              { name: "Self Assessment (2025–26)", d: 18, dr: 7, l: 4 },
              { name: "Accounts & CT600", d: 10, dr: 5, l: 3 },
              { name: "MTD VAT Quarters", d: 9, dr: 4, l: 2 },
              { name: "PAYE / RTI Monthly", d: 5, dr: 3, l: 2 },
            ].map((row) => {
              const total = row.d + row.dr + row.l;
              return (
                <div key={row.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-ink">{row.name}</span>
                    <span className="tabular-nums text-ink-soft">
                      {row.d} done · {row.dr} drafted · {row.l} left
                    </span>
                  </div>
                  <div
                    style={{ backgroundColor: "#e2e8f0" }}
                    className="flex h-2.5 w-full overflow-hidden rounded-full"
                  >
                    <div
                      style={{
                        width: `${(row.d / total) * 100}%`,
                        backgroundColor: "#0f766e",
                      }}
                    />
                    <div
                      style={{
                        width: `${(row.dr / total) * 100}%`,
                        backgroundColor: "#f59e0b",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          {[
            { tag: "MTD VAT", title: "MTD VAT", sub: "15 VAT clients · then file" },
            {
              tag: "CT600",
              title: "CT600 & Accounts",
              sub: "18 Ltd companies · FRS 105",
            },
            {
              tag: "SA100",
              title: "Self Assessment",
              sub: "29 people & sole traders",
            },
            { tag: "PAYE", title: "PAYE / RTI", sub: "10 employers · FPS & EPS" },
            {
              tag: "CH",
              title: "Company Secretarial",
              sub: "CS01 & Annual Accounts",
            },
            {
              tag: "Billing",
              title: "Invoices",
              sub: "Bill any client from one desk",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="flex flex-col justify-between rounded-2xl border border-line bg-white p-3.5 shadow-sm"
            >
              <div>
                <span className="rounded-full bg-sea/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sea">
                  {card.tag}
                </span>
                <p className="display mt-2 text-base font-semibold text-ink">
                  {card.title}
                </p>
                <p className="mt-0.5 text-xs text-ink-soft">{card.sub}</p>
              </div>
              <p className="mt-2 text-xs font-bold text-sea">Open →</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SaScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="grid h-full gap-4 lg:grid-cols-[1.5fr_1fr]">
      <div className="flex flex-col justify-between rounded-2xl border border-line bg-white p-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-sea">
                SA100 · 2025–26 · Step 2/6
              </p>
              <h3 className="display text-xl text-ink">Employment (SA102)</h3>
            </div>
            <ActionButton pressed={pressing} done={clicked}>
              {clicked ? "✓ P45 scanned" : "Upload P60 / P45"}
            </ActionButton>
          </div>

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-sand/20 px-3 py-2">
              <p className="text-[11px] text-ink-soft">
                Box 1 · Pay from employment
              </p>
              <p className="text-sm font-bold tabular-nums text-ink">
                {clicked ? "£38,750.00" : "£0.00"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-sand/20 px-3 py-2">
              <p className="text-[11px] text-ink-soft">Box 2 · UK tax taken off</p>
              <p className="text-sm font-bold tabular-nums text-ink">
                {clicked ? "£5,236.00" : "£0.00"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-sand/20 px-3 py-2">
              <p className="text-[11px] text-ink-soft">
                Box 4 · Employer PAYE ref
              </p>
              <p className="font-mono text-sm font-bold text-ink">
                {clicked ? "120/TE66564" : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-sand/20 px-3 py-2">
              <p className="text-[11px] text-ink-soft">Box 5 · Employer name</p>
              <p className="text-sm font-bold text-ink">
                {clicked ? "Northbridge Tech Ltd" : "—"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
          <span className="font-semibold text-sea">+ Add another employment</span>
          <StatusPill
            done={clicked}
            label={clicked ? "4 boxes populated" : "Awaiting P45"}
          />
        </div>
      </div>

      <div className="flex flex-col justify-between rounded-2xl border border-sea/25 bg-white p-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-sea">
            Live SA302 Calculation
          </p>
          <p className="display mt-1 text-3xl font-bold tabular-nums text-ink">
            {clicked ? "£1,842.60" : "£0.00"}
          </p>
          <dl className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Total income</dt>
              <dd className="font-semibold tabular-nums">
                {clicked ? "£53,150.00" : "£14,400.00"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-soft">Personal Allowance</dt>
              <dd className="font-semibold tabular-nums">£12,570.00</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-soft">Paid via PAYE</dt>
              <dd className="font-semibold tabular-nums text-emerald-700">
                {clicked ? "−£5,236.00" : "£0.00"}
              </dd>
            </div>
          </dl>
        </div>
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
          P45 copy saved automatically in Books → Documents.
        </div>
      </div>
    </div>
  );
}

function BankScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-3">
        <div>
          <p className="text-sm font-bold text-ink">
            Barclays Business Account (Apr 2025 – Apr 2026)
          </p>
          <p className="text-xs text-ink-soft">
            184 transactions extracted · Opening £4,120.50 → Closing £18,940.15
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill
            done={clicked}
            label={clicked ? "Reconciled · £0.00" : "Ready to convert"}
          />
          <ActionButton pressed={pressing} done={clicked}>
            {clicked ? "✓ Converted" : "Convert & Allocate"}
          </ActionButton>
        </div>
      </div>

      <div className="grid flex-1 gap-3.5 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-white p-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-900">
                Income
              </span>
              <span className="text-sm font-bold tabular-nums text-emerald-900">
                £64,200.00
              </span>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between rounded-xl border border-line bg-sand/20 px-3 py-2">
                <span className="font-semibold text-ink">
                  Self-employed turnover (SA103)
                </span>
                <span className="font-bold tabular-nums text-emerald-700">
                  £49,800
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-line bg-sand/20 px-3 py-2">
                <span className="font-semibold text-ink">
                  Property rental income (SA105)
                </span>
                <span className="font-bold tabular-nums text-emerald-700">
                  £14,400
                </span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-ink-soft">
            Ready to pull into SA100 boxes
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-white p-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-900">
                Expenses
              </span>
              <span className="text-sm font-bold tabular-nums text-amber-950">
                £11,480.00
              </span>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between rounded-xl border border-line bg-sand/20 px-3 py-2">
                <span className="font-semibold text-ink">
                  Materials &amp; repairs
                </span>
                <span className="font-bold tabular-nums text-amber-900">
                  £7,890
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-line bg-sand/20 px-3 py-2">
                <span className="font-semibold text-ink">
                  Software, travel &amp; office
                </span>
                <span className="font-bold tabular-nums text-amber-900">
                  £3,590
                </span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-ink-soft">
            Grouped by HMRC expense heading
          </p>
        </div>
      </div>
    </div>
  );
}

function CtScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-sea">
            Northbridge Studio Ltd · YE 31 Mar 2026
          </p>
          <h3 className="display text-xl text-ink">
            FRS 105 Micro-Entity Accounts &amp; CT600
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill
            done={clicked}
            label={clicked ? "Submitted to HMRC" : "Draft balanced"}
          />
          <ActionButton pressed={pressing} done={clicked}>
            {clicked ? "✓ CT600 Filed" : "Submit CT600"}
          </ActionButton>
        </div>
      </div>

      <div className="grid flex-1 gap-3.5 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-4 text-xs">
          <p className="font-bold uppercase tracking-wider text-sea">
            Profit &amp; Loss
          </p>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Turnover</dt>
              <dd className="font-semibold tabular-nums">£248,000</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-soft">Operating charges</dt>
              <dd className="font-semibold tabular-nums">(£161,400)</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-2 font-semibold">
              <dt>Profit before tax</dt>
              <dd className="tabular-nums">£86,600</dd>
            </div>
            <div className="flex justify-between font-bold text-sea">
              <dt>Corporation Tax (marginal relief)</dt>
              <dd className="tabular-nums">(£19,225)</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-line bg-white p-4 text-xs">
          <p className="font-bold uppercase tracking-wider text-sea">
            Balance Sheet (FRS 105)
          </p>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Fixed &amp; current assets</dt>
              <dd className="font-semibold tabular-nums">£107,250</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-soft">Creditors within one year</dt>
              <dd className="font-semibold tabular-nums">(£28,625)</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-2 font-bold">
              <dt>Total net assets</dt>
              <dd className="tabular-nums">£78,625</dd>
            </div>
            <div className="flex justify-between font-bold text-sea">
              <dt>Capital and reserves</dt>
              <dd className="tabular-nums">£78,625</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

function VatScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-sea">
            Thames Coffee Roasters Ltd · VRN 412 8890 14
          </p>
          <h3 className="display text-xl text-ink">
            MTD VAT Return (Q3 · Jul to Sep 2026)
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill
            done={clicked}
            label={clicked ? "Submitted to HMRC" : "Ready to file"}
          />
          <ActionButton pressed={pressing} done={clicked}>
            {clicked ? "✓ Filed" : "Submit VAT"}
          </ActionButton>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-2xl border border-line bg-white p-4">
          <p className="text-ink-soft">Box 1 · VAT due on sales</p>
          <p className="display mt-1 text-2xl font-bold tabular-nums text-ink">
            £14,280.00
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-4">
          <p className="text-ink-soft">Box 4 · VAT reclaimed</p>
          <p className="display mt-1 text-2xl font-bold tabular-nums text-ink">
            £6,140.00
          </p>
        </div>
        <div
          style={{ backgroundColor: "#0f766e", color: "#ffffff" }}
          className="rounded-2xl p-4"
        >
          <p className="text-white/80">Box 5 · Net VAT to pay</p>
          <p className="display mt-1 text-2xl font-bold tabular-nums">
            £8,140.00
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-2.5 text-xs">
        <span className="text-ink-soft">
          Box 6 Total sales: <strong className="text-ink">£71,400</strong> · Box
          7 Purchases: <strong className="text-ink">£30,700</strong>
        </span>
        <span className="font-bold text-sea">Due 7 Nov 2026</span>
      </div>
    </div>
  );
}

function PayrollScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-sea">
            Harbour Care Group Ltd · PAYE 120/HC88412
          </p>
          <h3 className="display text-xl text-ink">
            Month 6 Payroll Run (14 employees)
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill
            done={clicked}
            label={clicked ? "RTI FPS Submitted" : "Draft calculated"}
          />
          <ActionButton pressed={pressing} done={clicked}>
            {clicked ? "✓ Submitted" : "Submit FPS"}
          </ActionButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-ink-soft">Gross Pay</p>
          <p className="display mt-1 text-xl font-bold tabular-nums text-ink">
            £39,420
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-ink-soft">PAYE Tax</p>
          <p className="display mt-1 text-xl font-bold tabular-nums text-ink">
            £5,810
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-ink-soft">Employee &amp; Emp. NI</p>
          <p className="display mt-1 text-xl font-bold tabular-nums text-ink">
            £6,245
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-ink-soft">NEST Pension</p>
          <p className="display mt-1 text-xl font-bold tabular-nums text-ink">
            £2,315
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-2.5 text-xs">
        <span className="text-ink-soft">
          14 PDF payslips generated · BACS file &amp; P32 summary ready
        </span>
        <span className="font-bold text-emerald-700">
          {clicked ? "Accepted by HMRC" : "Ready for payday"}
        </span>
      </div>
    </div>
  );
}

function ChScreen({
  clicked,
  pressing,
}: {
  clicked: boolean;
  pressing: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-sea">
            Company Secretarial · Companies House
          </p>
          <h3 className="display text-xl text-ink">
            CS01 &amp; Annual Accounts Deadlines
          </h3>
        </div>
        <StatusPill
          done={clicked}
          label={clicked ? "CS01 Submitted" : "1 filing ready"}
        />
      </div>

      <div className="space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-2.5">
          <div>
            <p className="font-bold text-ink">Northbridge Studio Ltd</p>
            <p className="text-[11px] text-ink-soft">
              No. 11842901 · Confirmation Statement (CS01)
            </p>
          </div>
          <StatusPill done label="Filed" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-2.5">
          <div>
            <p className="font-bold text-ink">Oakwood Builders Ltd</p>
            <p className="text-[11px] text-ink-soft">
              No. 09451238 · Micro-Entity Accounts (iXBRL)
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900">
            Due in 18 days
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-2.5">
          <div>
            <p className="font-bold text-ink">Thames Coffee Roasters Ltd</p>
            <p className="text-[11px] text-ink-soft">
              No. 13209874 · Confirmation Statement (CS01)
            </p>
          </div>
          <ActionButton pressed={pressing} done={clicked}>
            {clicked ? "✓ Submitted to CH" : "Submit CS01"}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

export function ProductCanvases() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState<"approach" | "hover" | "pressing" | "done">(
    "approach",
  );
  const [fading, setFading] = useState(false);
  const [isMdUp, setIsMdUp] = useState(true);
  const [targetPx, setTargetPx] = useState<{ x: number; y: number } | null>(
    null,
  );
  const stageRef = useRef<HTMLDivElement | null>(null);

  const active = MODULES[activeIndex] ?? MODULES[0];

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsMdUp(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Measure the real center of the active button ([data-demo-target="1"]) inside the stage
  useEffect(() => {
    function measureTarget() {
      const stage = stageRef.current;
      if (!stage) return;
      const btn = stage.querySelector<HTMLElement>('[data-demo-target="1"]');
      if (!btn) return;
      const sr = stage.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      setTargetPx({
        x: br.left - sr.left + br.width * 0.5,
        y: br.top - sr.top + br.height * 0.5,
      });
    }
    const raf = window.requestAnimationFrame(measureTarget);
    const t = window.setTimeout(measureTarget, 90);
    window.addEventListener("resize", measureTarget);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      window.removeEventListener("resize", measureTarget);
    };
  }, [activeIndex, isMdUp, fading]);

  // Smooth calm choreography: start nearby -> glide onto real button -> press button -> status updates -> next card
  useEffect(() => {
    if (paused) return;
    setPhase("approach");
    const tHover = window.setTimeout(() => setPhase("hover"), 180);
    const tPress = window.setTimeout(() => setPhase("pressing"), 1420);
    const tDone = window.setTimeout(() => setPhase("done"), 1720);
    const tFade = window.setTimeout(() => setFading(true), 4600);
    const tNext = window.setTimeout(() => {
      setActiveIndex((i) => (i + 1) % MODULES.length);
      setFading(false);
    }, 4920);

    return () => {
      window.clearTimeout(tHover);
      window.clearTimeout(tPress);
      window.clearTimeout(tDone);
      window.clearTimeout(tFade);
      window.clearTimeout(tNext);
    };
  }, [activeIndex, paused]);

  function selectTab(idx: number) {
    setPaused(true);
    setFading(true);
    window.setTimeout(() => {
      setActiveIndex(idx);
      setPhase("done");
      setFading(false);
    }, 160);
  }

  const clicked = phase === "done";
  const pressing = phase === "pressing";
  const cursorLeft = targetPx
    ? phase === "approach"
      ? Math.max(24, targetPx.x - 42)
      : targetPx.x
    : null;
  const cursorTop = targetPx
    ? phase === "approach"
      ? targetPx.y + 34
      : targetPx.y
    : null;

  return (
    <section
      aria-label="Interactive walkthrough of HydraTax modules"
      className="bg-white py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
            Inside the workspace
          </p>
          <h2 className="display mt-2 text-3xl text-ink md:text-5xl">
            Every UK filing module, live in one calm desk.
          </h2>
          <p className="mt-3 text-base text-ink-soft md:text-lg">
            See how HydraTax handles each filing step, or click any tab to
            inspect it yourself.
          </p>
        </div>

        {/* Crisp glossy frosted-white showcase container */}
        <div
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          style={{
            background:
              "linear-gradient(180deg, #ffffff 0%, #f8fafc 60%, #f1f5f9 100%)",
            borderRadius: "1.75rem",
            border: "1px solid #e2e8f0",
            boxShadow:
              "inset 0 2px 0 rgba(255,255,255,0.98), 0 24px 60px -30px rgba(15,23,42,0.18)",
          }}
          className="mt-10 p-4 sm:p-6"
        >
          {/* Module pill bar */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {MODULES.map((m, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => selectTab(idx)}
                  style={
                    isActive
                      ? {
                          backgroundColor: "#0f766e",
                          color: "#ffffff",
                          borderColor: "#0f766e",
                        }
                      : {
                          backgroundColor: "#ffffff",
                          color: "#334155",
                          borderColor: "#d0d7dd",
                        }
                  }
                  className="rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-sm transition sm:text-sm"
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Real HydraTax App Frame */}
          <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-white shadow-lg">
            <div className="flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-3">
              <div className="flex items-center gap-2.5">
                <span
                  style={{ backgroundColor: "#0f766e", color: "#ffffff" }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold"
                >
                  H
                </span>
                <span className="font-display text-sm font-bold text-ink">
                  HydraTax
                </span>
                <span className="hidden text-xs text-ink-soft sm:inline">
                  · {active.label}
                </span>
              </div>
              <div className="hidden items-center gap-4 text-xs font-medium text-ink-soft sm:flex">
                <span>Home</span>
                <span className="font-bold text-sea">Dashboard</span>
                <span>Support</span>
              </div>
            </div>

            {/* Fixed-height workspace canvas on desktop; fluid on mobile */}
            <div
              ref={stageRef}
              style={{
                position: "relative",
                backgroundColor: "#ffffff",
                ...(isMdUp
                  ? { height: "410px", overflow: "hidden" }
                  : { minHeight: "360px", overflow: "visible" }),
              }}
              className="p-4 sm:p-5"
            >
              <div
                style={{
                  opacity: fading ? 0 : 1,
                  transform: fading ? "translateY(5px)" : "translateY(0)",
                  transition: "opacity 240ms ease, transform 240ms ease",
                  height: "100%",
                }}
              >
                {active.id === "overview" ? (
                  <OverviewScreen clicked={clicked} pressing={pressing} />
                ) : null}
                {active.id === "sa" ? (
                  <SaScreen clicked={clicked} pressing={pressing} />
                ) : null}
                {active.id === "bank" ? (
                  <BankScreen clicked={clicked} pressing={pressing} />
                ) : null}
                {active.id === "ct" ? (
                  <CtScreen clicked={clicked} pressing={pressing} />
                ) : null}
                {active.id === "vat" ? (
                  <VatScreen clicked={clicked} pressing={pressing} />
                ) : null}
                {active.id === "payroll" ? (
                  <PayrollScreen clicked={clicked} pressing={pressing} />
                ) : null}
                {active.id === "ch" ? (
                  <ChScreen clicked={clicked} pressing={pressing} />
                ) : null}
              </div>

              {/* Computer cursor that lands dead-center on the real action button and presses it (visible on mobile & desktop) */}
              {!paused && cursorLeft !== null && cursorTop !== null ? (
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: `${cursorLeft}px`,
                    top: `${cursorTop}px`,
                    transform: pressing
                      ? "translate(-4px, -3px) scale(0.86)"
                      : "translate(-4px, -3px) scale(1)",
                    transition:
                      "left 1200ms cubic-bezier(0.25, 0.8, 0.25, 1), top 1200ms cubic-bezier(0.25, 0.8, 0.25, 1), transform 140ms ease",
                    pointerEvents: "none",
                    zIndex: 25,
                  }}
                >
                  {pressing ? (
                    <>
                      {/* Outer expanding theme-coloured vibration ripple */}
                      <span
                        className="hydra-click-ripple-ring"
                        style={{
                          position: "absolute",
                          left: "4px",
                          top: "3px",
                          width: "34px",
                          height: "34px",
                          borderRadius: "9999px",
                          border: "2.5px solid #0f766e",
                          backgroundColor: "rgba(20, 184, 166, 0.22)",
                          boxShadow: "0 0 18px rgba(15, 118, 110, 0.55)",
                        }}
                      />
                      {/* Secondary delayed sonar ring */}
                      <span
                        className="hydra-click-ripple-ring"
                        style={{
                          position: "absolute",
                          left: "4px",
                          top: "3px",
                          width: "22px",
                          height: "22px",
                          borderRadius: "9999px",
                          border: "2px solid #14b8a6",
                          animationDelay: "110ms",
                        }}
                      />
                    </>
                  ) : null}
                  <div className={pressing ? "hydra-click-vibrate-pulse" : undefined}>
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      style={{
                        filter: pressing
                          ? "drop-shadow(0 0 8px rgba(15, 118, 110, 0.75))"
                          : "drop-shadow(0 2px 4px rgba(15, 23, 42, 0.35))",
                      }}
                    >
                      <path
                        d="M4.5 2.5L4.5 18.8L8.9 14.8L11.7 20.6L14.2 19.4L11.4 13.7L17.2 13.7L4.5 2.5Z"
                        fill={pressing ? "#0f766e" : "#0f172a"}
                        stroke="#ffffff"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link href="/create-account" className="btn btn-primary text-sm">
            Try the workplace yourself
          </Link>
        </div>
      </div>
    </section>
  );
}
