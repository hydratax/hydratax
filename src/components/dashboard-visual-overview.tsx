"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import type {
  PracticeActivityEvent,
  PracticeActivityKind,
  PracticeMemberRoster,
} from "@/server/analytics/practice-metrics";

export type DeskAccountItem = {
  id: string;
  name: string;
  status: "done" | "drafted" | "left";
  statusLabel: string;
  href: string;
};

export type DeskBucket = {
  id: string;
  label: string;
  href: string;
  done: number;
  drafted: number;
  left: number;
  accounts?: DeskAccountItem[];
};

type Granularity = "daily" | "weekly" | "monthly" | "yearly" | "custom";
type ChartLens =
  | "tax_filed"
  | "tax_drafted"
  | "payroll_hr"
  | "client_output"
  | "companies_house"
  | "books_tasks"
  | "total";

type Props = {
  desks: DeskBucket[];
  events: PracticeActivityEvent[];
  members: PracticeMemberRoster[];
  totalClients: number;
  practiceName?: string;
};

type CountsBag = {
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
};

type TimeBucket = CountsBag & {
  key: string;
  label: string;
  fullLabel: string;
  startMs: number;
  endMs: number;
};

type MemberSummaryRow = CountsBag & {
  id: string;
  name: string;
  role: string;
  clientsTouched: number;
  totalActions: number;
};

const WEIGHTS: Record<PracticeActivityKind, number> = {
  sa_submitted: 5,
  sa_drafted: 2,
  ct_submitted: 6,
  ct_drafted: 2,
  vat_submitted: 5,
  vat_drafted: 2,
  payroll_run: 5,
  payroll_draft: 2,
  employee_added: 2,
  confirmation_statement: 4,
  company_formed: 6,
  letter: 2,
  invoice: 2,
  email: 1,
  bank_book: 2,
  document_upload: 1,
  task_done: 2,
  client_onboard: 3,
  other: 1,
};

const KIND_LABELS: Record<PracticeActivityKind, string> = {
  sa_submitted: "Self Assessment submitted",
  sa_drafted: "Self Assessment drafted",
  ct_submitted: "Company / CT600 submitted",
  ct_drafted: "Company / Accounts drafted",
  vat_submitted: "MTD VAT submitted",
  vat_drafted: "MTD VAT drafted",
  payroll_run: "Payroll run / RTI submitted",
  payroll_draft: "Payroll drafted / managed",
  employee_added: "Employee added / managed",
  confirmation_statement: "Confirmation statement (CS01)",
  company_formed: "Company formed",
  letter: "Letter drafted",
  invoice: "Invoice sent",
  email: "Email / pack sent",
  bank_book: "Bank statement / books",
  document_upload: "Document uploaded",
  task_done: "Task completed",
  client_onboard: "Client onboarded",
  other: "Other log activity",
};

function emptyCounts(): CountsBag {
  return {
    sa_submitted: 0,
    sa_drafted: 0,
    ct_submitted: 0,
    ct_drafted: 0,
    vat_submitted: 0,
    vat_drafted: 0,
    payroll_run: 0,
    payroll_draft: 0,
    employee_added: 0,
    confirmation_statement: 0,
    company_formed: 0,
    letter: 0,
    invoice: 0,
    invoicePence: 0,
    email: 0,
    bank_book: 0,
    document_upload: 0,
    task_done: 0,
    client_onboard: 0,
    other: 0,
    score: 0,
  };
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function formatPounds(pence: number): string {
  if (pence <= 0) return "£0";
  const pounds = pence / 100;
  if (pounds >= 1000) return `£${(pounds / 1000).toFixed(1)}k`;
  return `£${Math.round(pounds).toLocaleString("en-GB")}`;
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Interactive 3D tilt wrapper with dynamic specular cursor sheen */
function Tilt3DCard({
  children,
  onClick,
  style,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  style?: React.CSSProperties;
  className?: string;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - y) * 10,
      ry: (x - 0.5) * 12,
      gx: Math.round(x * 100),
      gy: Math.round(y * 100),
      active: true,
    });
  };

  const handleLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        ...style,
        transform: `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translateY(${tilt.active ? -3 : 0}px)`,
        transition: tilt.active
          ? "transform 90ms ease-out, box-shadow 180ms ease"
          : "transform 360ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms ease",
        boxShadow: tilt.active
          ? "0 20px 36px -18px rgba(4, 47, 46, 0.28), 0 4px 10px -4px rgba(4, 47, 46, 0.12), inset 0 1px 0 rgba(255,255,255,0.85)"
          : "0 10px 22px -18px rgba(4, 47, 46, 0.22), inset 0 1px 0 rgba(255,255,255,0.75)",
        position: "relative",
        overflow: "hidden",
        transformStyle: "preserve-3d",
      }}
      className={`${onClick ? "cursor-pointer" : ""} ${className}`}
    >
      <div
        aria-hidden="true"
        style={{
          pointerEvents: "none",
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,${tilt.active ? 0.55 : 0.22}) 0%, rgba(255,255,255,0) 62%)`,
          transition: "opacity 200ms ease",
        }}
      />
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </div>
  );
}

function buildBuckets(
  granularity: Granularity,
  customFrom: string,
  customTo: string,
): TimeBucket[] {
  const now = new Date();
  const buckets: TimeBucket[] = [];

  if (granularity === "custom") {
    const dayMs = 86_400_000;
    const rawStart = Date.parse(`${customFrom}T00:00:00.000Z`);
    const rawEnd = Date.parse(`${customTo}T00:00:00.000Z`);
    const startUtc = Number.isNaN(rawStart)
      ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29)
      : rawStart;
    const endInclusive = Number.isNaN(rawEnd)
      ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      : rawEnd;
    const rangeStart = Math.min(startUtc, endInclusive);
    const rangeEnd = Math.max(startUtc, endInclusive) + dayMs;
    const spanDays = Math.max(1, Math.round((rangeEnd - rangeStart) / dayMs));

    if (spanDays <= 31) {
      for (let t = rangeStart; t < rangeEnd; t += dayMs) {
        const d = new Date(t);
        buckets.push({
          key: d.toISOString().slice(0, 10),
          label: d.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          }),
          fullLabel: d.toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }),
          startMs: t,
          endMs: Math.min(t + dayMs, rangeEnd),
          ...emptyCounts(),
        });
      }
      return buckets;
    }

    if (spanDays <= 140) {
      const weekMs = 7 * dayMs;
      for (let t = rangeStart; t < rangeEnd; t += weekMs) {
        const endMs = Math.min(t + weekMs, rangeEnd);
        const d = new Date(t);
        const endD = new Date(endMs - dayMs);
        const label = d.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        });
        buckets.push({
          key: d.toISOString().slice(0, 10),
          label,
          fullLabel: `${label} to ${endD.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          })}`,
          startMs: t,
          endMs,
          ...emptyCounts(),
        });
      }
      return buckets;
    }

    const startD = new Date(rangeStart);
    const endD = new Date(rangeEnd - 1);
    let y = startD.getUTCFullYear();
    let m = startD.getUTCMonth();
    const endY = endD.getUTCFullYear();
    const endM = endD.getUTCMonth();
    while (y < endY || (y === endY && m <= endM)) {
      const msStart = Math.max(rangeStart, Date.UTC(y, m, 1));
      const msEnd = Math.min(rangeEnd, Date.UTC(y, m + 1, 1));
      const d = new Date(Date.UTC(y, m, 1));
      buckets.push({
        key: `${y}-${String(m + 1).padStart(2, "0")}`,
        label: d.toLocaleDateString("en-GB", {
          month: "short",
          year: "2-digit",
          timeZone: "UTC",
        }),
        fullLabel: d.toLocaleDateString("en-GB", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
        startMs: msStart,
        endMs: msEnd,
        ...emptyCounts(),
      });
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
      if (buckets.length >= 36) break;
    }
    return buckets;
  }

  if (granularity === "daily") {
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    const dayMs = 86_400_000;
    for (let i = 13; i >= 0; i--) {
      const startMs = todayUtc - i * dayMs;
      const endMs = startMs + dayMs;
      const d = new Date(startMs);
      buckets.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }),
        fullLabel: d.toLocaleDateString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }),
        startMs,
        endMs,
        ...emptyCounts(),
      });
    }
    return buckets;
  }

  if (granularity === "weekly") {
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    const dayMs = 86_400_000;
    const dow = (new Date(todayUtc).getUTCDay() + 6) % 7;
    const thisMonday = todayUtc - dow * dayMs;
    const weekMs = 7 * dayMs;
    for (let i = 11; i >= 0; i--) {
      const startMs = thisMonday - i * weekMs;
      const endMs = startMs + weekMs;
      const d = new Date(startMs);
      const endD = new Date(endMs - dayMs);
      const label = d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
      buckets.push({
        key: d.toISOString().slice(0, 10),
        label,
        fullLabel: `Wk ${label} to ${endD.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        })}`,
        startMs,
        endMs,
        ...emptyCounts(),
      });
    }
    return buckets;
  }

  if (granularity === "monthly") {
    for (let i = 11; i >= 0; i--) {
      const startMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1);
      const endMs = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth() - i + 1,
        1,
      );
      const d = new Date(startMs);
      buckets.push({
        key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
        label: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
        fullLabel: d.toLocaleDateString("en-GB", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
        startMs,
        endMs,
        ...emptyCounts(),
      });
    }
    return buckets;
  }

  const thisYear = now.getUTCFullYear();
  for (let i = 3; i >= 0; i--) {
    const y = thisYear - i;
    buckets.push({
      key: String(y),
      label: String(y),
      fullLabel: `Year ${y}`,
      startMs: Date.UTC(y, 0, 1),
      endMs: Date.UTC(y + 1, 0, 1),
      ...emptyCounts(),
    });
  }
  return buckets;
}

const GRANULARITY_LABELS: Record<
  Granularity,
  { short: string; windowDesc: string }
> = {
  daily: { short: "Daily", windowDesc: "Last 14 days" },
  weekly: { short: "Weekly", windowDesc: "Last 12 weeks" },
  monthly: { short: "Monthly", windowDesc: "Last 12 months" },
  yearly: { short: "Yearly", windowDesc: "Last 4 years" },
  custom: { short: "Custom", windowDesc: "Custom date range" },
};

type Series3D = {
  key: keyof CountsBag;
  name: string;
  frontTop: string;
  frontBottom: string;
  capColor: string;
  sideColor: string;
  swatch: string;
};

const LENS_CONFIG: Record<ChartLens, { label: string; series: Series3D[] }> = {
  tax_filed: {
    label: "Tax Filings (SA / CT / VAT)",
    series: [
      {
        key: "sa_submitted",
        name: "SA Filed",
        frontTop: "#14b8a6",
        frontBottom: "#0f766e",
        capColor: "#5eead4",
        sideColor: "#115e59",
        swatch: "#0f766e",
      },
      {
        key: "ct_submitted",
        name: "CT600 / Accts",
        frontTop: "#38bdf8",
        frontBottom: "#0284c7",
        capColor: "#bae6fd",
        sideColor: "#0369a1",
        swatch: "#0284c7",
      },
      {
        key: "vat_submitted",
        name: "VAT Filed",
        frontTop: "#818cf8",
        frontBottom: "#4f46e5",
        capColor: "#c7d2fe",
        sideColor: "#3730a3",
        swatch: "#4f46e5",
      },
    ],
  },
  tax_drafted: {
    label: "Tax Drafts (SA / CT / VAT)",
    series: [
      {
        key: "sa_drafted",
        name: "SA Drafts",
        frontTop: "#2dd4bf",
        frontBottom: "#0d9488",
        capColor: "#99f6e4",
        sideColor: "#115e59",
        swatch: "#0d9488",
      },
      {
        key: "ct_drafted",
        name: "CT/Accts Drafts",
        frontTop: "#fbbf24",
        frontBottom: "#d97706",
        capColor: "#fde68a",
        sideColor: "#b45309",
        swatch: "#f59e0b",
      },
      {
        key: "vat_drafted",
        name: "VAT Drafts",
        frontTop: "#a78bfa",
        frontBottom: "#7c3aed",
        capColor: "#ddd6fe",
        sideColor: "#5b21b6",
        swatch: "#7c3aed",
      },
    ],
  },
  payroll_hr: {
    label: "Payroll & Employees",
    series: [
      {
        key: "payroll_run",
        name: "Payroll Runs / RTI",
        frontTop: "#34d399",
        frontBottom: "#059669",
        capColor: "#a7f3d0",
        sideColor: "#047857",
        swatch: "#059669",
      },
      {
        key: "payroll_draft",
        name: "Payroll Drafts",
        frontTop: "#38bdf8",
        frontBottom: "#0284c7",
        capColor: "#bae6fd",
        sideColor: "#0369a1",
        swatch: "#0284c7",
      },
      {
        key: "employee_added",
        name: "Employees Added",
        frontTop: "#fbbf24",
        frontBottom: "#d97706",
        capColor: "#fde68a",
        sideColor: "#b45309",
        swatch: "#d97706",
      },
    ],
  },
  client_output: {
    label: "Letters, Invoices & Emails",
    series: [
      {
        key: "letter",
        name: "Letters",
        frontTop: "#a78bfa",
        frontBottom: "#7c3aed",
        capColor: "#ddd6fe",
        sideColor: "#5b21b6",
        swatch: "#7c3aed",
      },
      {
        key: "invoice",
        name: "Invoices",
        frontTop: "#38bdf8",
        frontBottom: "#0284c7",
        capColor: "#bae6fd",
        sideColor: "#0369a1",
        swatch: "#0284c7",
      },
      {
        key: "email",
        name: "Emails",
        frontTop: "#34d399",
        frontBottom: "#059669",
        capColor: "#a7f3d0",
        sideColor: "#047857",
        swatch: "#10b981",
      },
    ],
  },
  companies_house: {
    label: "Companies House",
    series: [
      {
        key: "confirmation_statement",
        name: "Confirmation Statements",
        frontTop: "#818cf8",
        frontBottom: "#4f46e5",
        capColor: "#c7d2fe",
        sideColor: "#3730a3",
        swatch: "#4f46e5",
      },
      {
        key: "company_formed",
        name: "Companies Formed",
        frontTop: "#fb7185",
        frontBottom: "#e11d48",
        capColor: "#fecdd3",
        sideColor: "#9f1239",
        swatch: "#e11d48",
      },
    ],
  },
  books_tasks: {
    label: "Books, Docs & Tasks",
    series: [
      {
        key: "bank_book",
        name: "Bank & Books",
        frontTop: "#fbbf24",
        frontBottom: "#d97706",
        capColor: "#fde68a",
        sideColor: "#b45309",
        swatch: "#d97706",
      },
      {
        key: "document_upload",
        name: "Documents",
        frontTop: "#38bdf8",
        frontBottom: "#0284c7",
        capColor: "#bae6fd",
        sideColor: "#0369a1",
        swatch: "#0284c7",
      },
      {
        key: "task_done",
        name: "Tasks Done",
        frontTop: "#14b8a6",
        frontBottom: "#0f766e",
        capColor: "#5eead4",
        sideColor: "#115e59",
        swatch: "#0f766e",
      },
    ],
  },
  total: {
    label: "Output Score",
    series: [
      {
        key: "score",
        name: "Weighted Output Score",
        frontTop: "#2dd4bf",
        frontBottom: "#0f766e",
        capColor: "#99f6e4",
        sideColor: "#115e59",
        swatch: "#0f766e",
      },
    ],
  },
};

export function DashboardVisualOverview({
  desks,
  events,
  members,
  practiceName = "HydraTax Practice",
}: Props) {
  const [visualMode, setVisualMode] = useState(false);
  const [granularity, setGranularity] = useState<Granularity>("monthly");
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 29);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [chartLens, setChartLens] = useState<ChartLens>("tax_filed");
  const [selectedMemberId, setSelectedMemberId] = useState<string>("all");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeSlice, setActiveSlice] = useState<
    "all" | "done" | "drafted" | "left"
  >("all");
  const [expandedDeskId, setExpandedDeskId] = useState<string | null>(null);
  const [deskFilter, setDeskFilter] = useState<
    "all" | "done" | "drafted" | "left"
  >("all");
  const [donutTilt, setDonutTilt] = useState({ rx: 46, ry: -6 });
  const [stageTilt, setStageTilt] = useState({ rx: 0, ry: 0 });

  const totals = useMemo(
    () =>
      desks.reduce(
        (acc, d) => ({
          done: acc.done + d.done,
          drafted: acc.drafted + d.drafted,
          left: acc.left + d.left,
        }),
        { done: 0, drafted: 0, left: 0 },
      ),
    [desks],
  );
  const grandTotal = totals.done + totals.drafted + totals.left;
  const activeRate = pct(totals.done + totals.drafted, grandTotal);
  const completionRate = pct(totals.done, grandTotal);

  const {
    buckets,
    windowTotals,
    windowStartMs,
    windowEndMs,
    prevHalfScore,
    currHalfScore,
    memberRows,
  } = useMemo(() => {
    const b = buildBuckets(granularity, customFrom, customTo);
    const windowStart = b[0]?.startMs ?? 0;
    const windowEnd = b[b.length - 1]?.endMs ?? Date.now();

    const memberAcc = new Map<
      string,
      Omit<MemberSummaryRow, "clientsTouched"> & { clients: Set<string> }
    >();
    for (const m of members) {
      memberAcc.set(m.id, {
        id: m.id,
        name: m.name,
        role: m.role,
        ...emptyCounts(),
        totalActions: 0,
        clients: new Set(),
      });
    }

    const totalsObj = { ...emptyCounts(), totalActions: 0 };

    for (const ev of events) {
      const ts = Date.parse(ev.at);
      if (Number.isNaN(ts) || ts < windowStart || ts >= windowEnd) continue;

      const w = WEIGHTS[ev.kind] ?? 1;

      if (ev.actorId && memberAcc.has(ev.actorId)) {
        const row = memberAcc.get(ev.actorId)!;
        row[ev.kind] += 1;
        if (ev.kind === "invoice" && ev.amountPence) {
          row.invoicePence += ev.amountPence;
        }
        row.score += w;
        row.totalActions += 1;
        if (ev.clientId) row.clients.add(ev.clientId);
      }

      if (selectedMemberId !== "all" && ev.actorId !== selectedMemberId) {
        continue;
      }

      totalsObj[ev.kind] += 1;
      if (ev.kind === "invoice" && ev.amountPence) {
        totalsObj.invoicePence += ev.amountPence;
      }
      totalsObj.score += w;
      totalsObj.totalActions += 1;

      for (const bucket of b) {
        if (ts >= bucket.startMs && ts < bucket.endMs) {
          bucket[ev.kind] += 1;
          if (ev.kind === "invoice" && ev.amountPence) {
            bucket.invoicePence += ev.amountPence;
          }
          bucket.score += w;
          break;
        }
      }
    }

    const mid = Math.floor(b.length / 2);
    const firstHalf = b.slice(0, mid).reduce((s, x) => s + x.score, 0);
    const secondHalf = b.slice(mid).reduce((s, x) => s + x.score, 0);

    const mRows: MemberSummaryRow[] = Array.from(memberAcc.values())
      .map((m) => {
        const { clients, ...rest } = m;
        return { ...rest, clientsTouched: clients.size };
      })
      .sort((a, z) => z.score - a.score || z.totalActions - a.totalActions);

    return {
      buckets: b,
      windowTotals: totalsObj,
      windowStartMs: windowStart,
      windowEndMs: windowEnd,
      prevHalfScore: firstHalf,
      currHalfScore: secondHalf,
      memberRows: mRows,
    };
  }, [events, granularity, customFrom, customTo, members, selectedMemberId]);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  const periodDescription =
    granularity === "custom"
      ? `${customFrom} to ${customTo}`
      : GRANULARITY_LABELS[granularity].windowDesc;

  const collectReportData = (targetMemberId: string) => {
    const targetName =
      targetMemberId === "all"
        ? "All team members"
        : members.find((m) => m.id === targetMemberId)?.name ?? "Member";
    const filteredEvents = events
      .filter((ev) => {
        const ts = Date.parse(ev.at);
        if (Number.isNaN(ts) || ts < windowStartMs || ts >= windowEndMs) {
          return false;
        }
        if (targetMemberId !== "all" && ev.actorId !== targetMemberId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

    const summary = { ...emptyCounts(), totalActions: filteredEvents.length };
    const touchedClients = new Set<string>();
    for (const ev of filteredEvents) {
      summary[ev.kind] += 1;
      if (ev.kind === "invoice" && ev.amountPence) {
        summary.invoicePence += ev.amountPence;
      }
      summary.score += WEIGHTS[ev.kind] ?? 1;
      if (ev.clientId) touchedClients.add(ev.clientId);
    }

    return {
      targetName,
      filteredEvents,
      summary,
      clientsTouched: touchedClients.size,
    };
  };

  /** One-click exhaustive CSV Member Performance Report */
  const downloadReportCsv = (targetMemberId: string) => {
    const { targetName, filteredEvents, summary, clientsTouched } =
      collectReportData(targetMemberId);
    const lines: string[] = [];
    lines.push([csvCell("HydraTax Executive Member Performance Report")].join(","));
    lines.push([csvCell("Practice"), csvCell(practiceName)].join(","));
    lines.push([csvCell("Member"), csvCell(targetName)].join(","));
    lines.push(
      [
        csvCell("Period"),
        csvCell(`${GRANULARITY_LABELS[granularity].short} (${periodDescription})`),
      ].join(","),
    );
    lines.push([csvCell("Generated"), csvCell(new Date().toISOString())].join(","));
    lines.push("");
    lines.push([csvCell("EXHAUSTIVE PERFORMANCE SUMMARY"), csvCell("COUNT")].join(","));
    lines.push([csvCell("Self Assessment returns filed (SA100/SA800)"), summary.sa_submitted].join(","));
    lines.push([csvCell("Self Assessment returns drafted"), summary.sa_drafted].join(","));
    lines.push([csvCell("Company accounts & CT600 filed"), summary.ct_submitted].join(","));
    lines.push([csvCell("Company accounts & CT600 drafted"), summary.ct_drafted].join(","));
    lines.push([csvCell("MTD VAT returns submitted"), summary.vat_submitted].join(","));
    lines.push([csvCell("MTD VAT returns drafted"), summary.vat_drafted].join(","));
    lines.push([csvCell("Payroll runs / RTI submitted"), summary.payroll_run].join(","));
    lines.push([csvCell("Payroll drafts / adjustments"), summary.payroll_draft].join(","));
    lines.push([csvCell("Employees added / managed"), summary.employee_added].join(","));
    lines.push([csvCell("Confirmation statements (CS01) filed"), summary.confirmation_statement].join(","));
    lines.push([csvCell("Companies formed (incorporations)"), summary.company_formed].join(","));
    lines.push([csvCell("Letters drafted"), summary.letter].join(","));
    lines.push(
      [
        csvCell("Invoices sent"),
        summary.invoice,
        csvCell(
          summary.invoicePence > 0
            ? `Total billed: £${(summary.invoicePence / 100).toFixed(2)}`
            : "",
        ),
      ].join(","),
    );
    lines.push([csvCell("Emails & packs sent"), summary.email].join(","));
    lines.push([csvCell("Bank statements & books processed"), summary.bank_book].join(","));
    lines.push([csvCell("Documents uploaded"), summary.document_upload].join(","));
    lines.push([csvCell("Tasks completed"), summary.task_done].join(","));
    lines.push([csvCell("Clients onboarded"), summary.client_onboard].join(","));
    lines.push([csvCell("Other logged activities"), summary.other].join(","));
    lines.push([csvCell("Total logged activities"), summary.totalActions].join(","));
    lines.push([csvCell("Clients touched"), clientsTouched].join(","));
    lines.push([csvCell("Weighted output score"), summary.score].join(","));

    if (targetMemberId === "all") {
      lines.push("");
      lines.push(
        [
          "MEMBER BREAKDOWN",
          "Role",
          "SA Filed",
          "SA Draft",
          "CT Filed",
          "CT Draft",
          "VAT Filed",
          "VAT Draft",
          "Payroll Runs",
          "Employees",
          "CS01",
          "Formed",
          "Letters",
          "Invoices",
          "Emails",
          "Bank/Books",
          "Docs",
          "Tasks",
          "Clients",
          "Output Score",
        ]
          .map(csvCell)
          .join(","),
      );
      for (const m of memberRows) {
        lines.push(
          [
            m.name,
            m.role,
            m.sa_submitted,
            m.sa_drafted,
            m.ct_submitted,
            m.ct_drafted,
            m.vat_submitted,
            m.vat_drafted,
            m.payroll_run,
            m.employee_added,
            m.confirmation_statement,
            m.company_formed,
            m.letter,
            m.invoice,
            m.email,
            m.bank_book,
            m.document_upload,
            m.task_done,
            m.clientsTouched,
            m.score,
          ]
            .map(csvCell)
            .join(","),
        );
      }
    }

    lines.push("");
    lines.push(
      [
        "REGISTERED ACTIVITY LOG",
        "Member",
        "Client",
        "Category",
        "Source",
        "Activity Summary",
        "Amount (GBP)",
      ]
        .map(csvCell)
        .join(","),
    );
    for (const ev of filteredEvents) {
      const mName = ev.actorId
        ? memberNameById.get(ev.actorId) ?? "Practice"
        : "Practice";
      const amt =
        typeof ev.amountPence === "number" && ev.amountPence > 0
          ? (ev.amountPence / 100).toFixed(2)
          : "";
      lines.push(
        [
          ev.at,
          mName,
          ev.clientName ?? "",
          KIND_LABELS[ev.kind] ?? ev.kind,
          ev.source,
          ev.summary,
          amt,
        ]
          .map(csvCell)
          .join(","),
      );
    }

    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = targetName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.href = url;
    a.download = `hydratax-performance-${safeName}-${granularity}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  /** One-click executive graphical PDF Member Performance Report */
  const openPrintableReport = async (targetMemberId: string) => {
    const { targetName, filteredEvents, summary, clientsTouched } =
      collectReportData(targetMemberId);
    const targetRole =
      targetMemberId === "all"
        ? `${members.length} practice members`
        : members.find((m) => m.id === targetMemberId)?.role ?? "Team member";

    const targetBuckets = buildBuckets(granularity, customFrom, customTo);
    for (const ev of filteredEvents) {
      const ts = Date.parse(ev.at);
      if (Number.isNaN(ts)) continue;
      for (const bk of targetBuckets) {
        if (ts >= bk.startMs && ts < bk.endMs) {
          bk[ev.kind] += 1;
          bk.score += WEIGHTS[ev.kind] ?? 1;
          break;
        }
      }
    }
    const mid = Math.floor(targetBuckets.length / 2);
    const firstH = targetBuckets.slice(0, mid).reduce((s, x) => s + x.score, 0);
    const secondH = targetBuckets.slice(mid).reduce((s, x) => s + x.score, 0);
    const targetDeltaPct =
      firstH > 0
        ? Math.round(((secondH - firstH) / firstH) * 100)
        : secondH > 0
          ? 100
          : 0;

    const { generatePerformancePdfBytes } = await import(
      "@/lib/reports/performance-pdf"
    );
    const pdfBytes = await generatePerformancePdfBytes({
      practiceName,
      targetName,
      targetRole,
      periodLabel: GRANULARITY_LABELS[granularity].short,
      periodDescription,
      efficiencyDeltaPct: targetDeltaPct,
      clientsTouched,
      summary,
      buckets: targetBuckets.map((bk) => ({
        label: bk.label,
        taxFiled:
          bk.sa_submitted +
          bk.ct_submitted +
          bk.vat_submitted +
          bk.confirmation_statement +
          bk.company_formed,
        payrollOps: bk.payroll_run + bk.employee_added,
        drafts: bk.sa_drafted + bk.ct_drafted + bk.vat_drafted + bk.payroll_draft,
        clientComms:
          bk.letter +
          bk.invoice +
          bk.email +
          bk.bank_book +
          bk.document_upload +
          bk.task_done,
        score: bk.score,
      })),
      desks: desks.map((d) => ({
        id: d.id,
        label: d.label,
        done: d.done,
        drafted: d.drafted,
        left: d.left,
        accounts: d.accounts?.map((a) => ({
          name: a.name,
          status: a.status,
          statusLabel: a.statusLabel,
        })),
      })),
      events: filteredEvents,
      memberNameById,
    });

    const blob = new Blob([new Uint8Array(pdfBytes)], {
      type: "application/pdf",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = targetName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.href = url;
    a.download = `hydratax-performance-${safeName}-${granularity}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const efficiencyDeltaPct =
    prevHalfScore > 0
      ? Math.round(((currHalfScore - prevHalfScore) / prevHalfScore) * 100)
      : currHalfScore > 0
        ? 100
        : 0;
  const efficiencyLabel =
    efficiencyDeltaPct > 0
      ? "Efficiency improved"
      : efficiencyDeltaPct < 0
        ? "Efficiency dipped"
        : "Steady pace";

  // 3D Extruded Donut geometry
  const r = 60;
  const C = 2 * Math.PI * r;
  const doneLen = (grandTotal > 0 ? totals.done / grandTotal : 0) * C;
  const draftedLen = (grandTotal > 0 ? totals.drafted / grandTotal : 0) * C;
  const leftLen = (grandTotal > 0 ? totals.left / grandTotal : 0) * C;

  const centerCount =
    activeSlice === "done"
      ? totals.done
      : activeSlice === "drafted"
        ? totals.drafted
        : activeSlice === "left"
          ? totals.left
          : grandTotal;
  const centerLabel =
    activeSlice === "done"
      ? "Done / Filed"
      : activeSlice === "drafted"
        ? "Drafted"
        : activeSlice === "left"
          ? "Left to start"
          : "Total filings";

  // 3D Isometric Extruded SVG Chart Geometry (Bars only)
  const activeLens = LENS_CONFIG[chartLens];
  const chartW = 780;
  const chartH = 264;
  const padL = 44;
  const padR = 24;
  const padT = 26;
  const padB = 42;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const dx = 7;
  const dy = 5;

  const rawMax = Math.max(
    4,
    ...buckets.flatMap((bk) =>
      activeLens.series.map((s) => Number(bk[s.key] ?? 0)),
    ),
  );
  const yMax = Math.ceil(rawMax / 4) * 4;
  const yTicks = [0, yMax / 4, yMax / 2, (yMax * 3) / 4, yMax];

  const slotW = plotW / Math.max(1, buckets.length);
  const seriesCount = activeLens.series.length;
  const barGap = 6;
  const maxBarW = Math.min(18, Math.floor((slotW * 0.66) / seriesCount) - 3);
  const barW = Math.max(7, maxBarW);

  const latestActiveIdx = useMemo(() => {
    for (let i = buckets.length - 1; i >= 0; i--) {
      if (buckets[i].score > 0) return i;
    }
    return buckets.length - 1;
  }, [buckets]);
  const activeBucketIdx = hoveredIdx !== null ? hoveredIdx : latestActiveIdx;
  const inspectedBucket = buckets[activeBucketIdx] ?? buckets[buckets.length - 1];

  const maxMemberScore = Math.max(1, ...memberRows.map((m) => m.score));

  const scorecardItems = [
    {
      label: "Self Assessment filed",
      value: windowTotals.sa_submitted,
      sub: `${windowTotals.sa_drafted} SA100 / SA800 drafted`,
      accent: "#0f766e",
      bg: "linear-gradient(155deg, #ffffff 0%, #f0fdfa 100%)",
    },
    {
      label: "Company / CT600 filed",
      value: windowTotals.ct_submitted,
      sub: `${windowTotals.ct_drafted} accounts & CT drafted`,
      accent: "#0284c7",
      bg: "linear-gradient(155deg, #ffffff 0%, #f0f9ff 100%)",
    },
    {
      label: "MTD VAT submitted",
      value: windowTotals.vat_submitted,
      sub: `${windowTotals.vat_drafted} VAT returns drafted`,
      accent: "#4f46e5",
      bg: "linear-gradient(155deg, #ffffff 0%, #eef2ff 100%)",
    },
    {
      label: "Payroll runs / RTI",
      value: windowTotals.payroll_run,
      sub: `${windowTotals.payroll_draft} payroll drafts`,
      accent: "#059669",
      bg: "linear-gradient(155deg, #ffffff 0%, #ecfdf5 100%)",
    },
    {
      label: "Employees added / HR",
      value: windowTotals.employee_added,
      sub: "Starters, imports & updates",
      accent: "#d97706",
      bg: "linear-gradient(155deg, #ffffff 0%, #fffbeb 100%)",
    },
    {
      label: "Confirmation statements",
      value: windowTotals.confirmation_statement,
      sub: "CS01 filed at CH",
      accent: "#6366f1",
      bg: "linear-gradient(155deg, #ffffff 0%, #eef2ff 100%)",
    },
    {
      label: "Companies formed",
      value: windowTotals.company_formed,
      sub: "New incorporations",
      accent: "#e11d48",
      bg: "linear-gradient(155deg, #ffffff 0%, #fff1f2 100%)",
    },
    {
      label: "Letters drafted",
      value: windowTotals.letter,
      sub: "Client correspondence",
      accent: "#7c3aed",
      bg: "linear-gradient(155deg, #ffffff 0%, #f5f3ff 100%)",
    },
    {
      label: "Invoices sent",
      value: windowTotals.invoice,
      sub:
        windowTotals.invoicePence > 0
          ? `${formatPounds(windowTotals.invoicePence)} billed`
          : "Client billing",
      accent: "#0284c7",
      bg: "linear-gradient(155deg, #ffffff 0%, #f0f9ff 100%)",
    },
    {
      label: "Emails & packs sent",
      value: windowTotals.email,
      sub: "Client, portal & RTI packs",
      accent: "#10b981",
      bg: "linear-gradient(155deg, #ffffff 0%, #ecfdf5 100%)",
    },
    {
      label: "Bank statements & books",
      value: windowTotals.bank_book,
      sub: "Imports, ledger & TB",
      accent: "#d97706",
      bg: "linear-gradient(155deg, #ffffff 0%, #fffbeb 100%)",
    },
    {
      label: "Documents uploaded",
      value: windowTotals.document_upload,
      sub: "Client vault files",
      accent: "#0d9488",
      bg: "linear-gradient(155deg, #ffffff 0%, #f0fdfa 100%)",
    },
    {
      label: "Tasks completed",
      value: windowTotals.task_done,
      sub: "Practice tasks closed",
      accent: "#334155",
      bg: "linear-gradient(155deg, #ffffff 0%, #f8fafc 100%)",
    },
    {
      label: "Clients onboarded",
      value: windowTotals.client_onboard,
      sub: "New clients added",
      accent: "#0f766e",
      bg: "linear-gradient(155deg, #ffffff 0%, #f0fdfa 100%)",
    },
    {
      label: "Other log activities",
      value: windowTotals.other,
      sub: "Additional audit actions",
      accent: "#64748b",
      bg: "linear-gradient(155deg, #ffffff 0%, #f8fafc 100%)",
    },
  ];

  const selectedMemberName =
    selectedMemberId === "all"
      ? "All team members"
      : members.find((m) => m.id === selectedMemberId)?.name ?? "Member";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-start gap-3 sm:justify-end">
        <div
          role="tablist"
          aria-label="Practice overview display mode"
          className="grid w-full grid-cols-2 rounded-full border border-line bg-white p-1 shadow-sm sm:inline-flex sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!visualMode}
            onClick={() => setVisualMode(false)}
            style={
              !visualMode
                ? { backgroundColor: "#0f766e", color: "#ffffff" }
                : { color: "#475569" }
            }
            className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
          >
            Standard view
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={visualMode}
            onClick={() => setVisualMode(true)}
            style={
              visualMode
                ? { backgroundColor: "#0f766e", color: "#ffffff" }
                : { color: "#475569" }
            }
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
              <path d="M22 12A10 10 0 0 0 12 2v10z" />
            </svg>
            Visual live view
          </button>
        </div>
      </div>

      {visualMode ? (
        <div
          style={{
            background:
              "linear-gradient(180deg, #ffffff 0%, #f8fbfa 55%, #ffffff 100%)",
            boxShadow:
              "0 26px 60px -34px rgba(4, 47, 46, 0.28), inset 0 1px 0 rgba(255,255,255,0.9)",
          }}
          className="space-y-6 rounded-3xl border border-line p-5 sm:p-6"
        >
          {/* Analytics Controls Bar */}
          <div className="space-y-3 rounded-2xl border border-line/80 bg-white/90 px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-soft">
                  Period
                </span>
                <div
                  role="tablist"
                  aria-label="Analytics timeframe"
                  className="inline-flex flex-wrap rounded-full border border-line bg-sand/30 p-0.5"
                >
                  {(
                    [
                      "daily",
                      "weekly",
                      "monthly",
                      "yearly",
                      "custom",
                    ] as Granularity[]
                  ).map((g) => (
                    <button
                      key={g}
                      type="button"
                      role="tab"
                      aria-selected={granularity === g}
                      onClick={() => {
                        setGranularity(g);
                        setHoveredIdx(null);
                      }}
                      style={
                        granularity === g
                          ? {
                              background:
                                "linear-gradient(180deg, #14b8a6 0%, #0f766e 100%)",
                              color: "#ffffff",
                              boxShadow:
                                "0 4px 10px -4px rgba(15, 118, 110, 0.55)",
                            }
                          : { color: "#475569" }
                      }
                      className="rounded-full px-3 py-1 text-xs font-semibold transition"
                    >
                      {GRANULARITY_LABELS[g].short}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-ink-soft">
                  {periodDescription}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="dashboard-member-filter"
                  className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-soft"
                >
                  Member
                </label>
                <select
                  id="dashboard-member-filter"
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-xs focus:border-sea focus:outline-none"
                >
                  <option value="all">
                    All team members ({members.length})
                  </option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.role}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => downloadReportCsv(selectedMemberId)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-xs transition hover:border-sea hover:text-sea"
                >
                  CSV Report
                </button>
                <button
                  type="button"
                  onClick={() => openPrintableReport(selectedMemberId)}
                  style={{
                    background:
                      "linear-gradient(180deg, #14b8a6 0%, #0f766e 100%)",
                    color: "#ffffff",
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-xs transition hover:opacity-95"
                >
                  PDF Report
                </button>
              </div>
            </div>

            {granularity === "custom" ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-line/70 pt-2.5 text-xs">
                <span className="font-bold text-ink">Custom timeframe:</span>
                <label className="inline-flex items-center gap-1.5 text-ink-soft">
                  <span>From</span>
                  <input
                    type="date"
                    value={customFrom}
                    max={customTo}
                    onChange={(e) => {
                      setCustomFrom(e.target.value);
                      setHoveredIdx(null);
                    }}
                    className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink focus:border-sea focus:outline-none"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-ink-soft">
                  <span>To</span>
                  <input
                    type="date"
                    value={customTo}
                    min={customFrom}
                    onChange={(e) => {
                      setCustomTo(e.target.value);
                      setHoveredIdx(null);
                    }}
                    className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink focus:border-sea focus:outline-none"
                  />
                </label>
              </div>
            ) : null}
          </div>

          {/* Row 1: 4 Interactive 3D Tilt Executive KPI Cards */}
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Tilt3DCard
              onClick={() =>
                setActiveSlice((s) => (s === "done" ? "all" : "done"))
              }
              style={{
                borderColor: activeSlice === "done" ? "#0f766e" : "#bbf7d0",
                background:
                  "linear-gradient(155deg, #ffffff 0%, #ecfdf5 65%, #d1fae5 100%)",
              }}
              className="rounded-2xl border p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-emerald-800">
                  Done / Filed
                </span>
                <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-bold text-emerald-900 shadow-xs ring-1 ring-emerald-200 tabular-nums">
                  {completionRate}%
                </span>
              </div>
              <p className="display mt-1 text-3xl tabular-nums text-emerald-950">
                {totals.done}
              </p>
              <p className="mt-0.5 text-xs text-emerald-800/80">
                Live completed desk filings
              </p>
            </Tilt3DCard>

            <Tilt3DCard
              onClick={() =>
                setActiveSlice((s) => (s === "drafted" ? "all" : "drafted"))
              }
              style={{
                borderColor: activeSlice === "drafted" ? "#d97706" : "#fde68a",
                background:
                  "linear-gradient(155deg, #ffffff 0%, #fffbeb 65%, #fef3c7 100%)",
              }}
              className="rounded-2xl border p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-amber-900">
                  Drafted
                </span>
                <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-bold text-amber-900 shadow-xs ring-1 ring-amber-200 tabular-nums">
                  {pct(totals.drafted, grandTotal)}%
                </span>
              </div>
              <p className="display mt-1 text-3xl tabular-nums text-amber-950">
                {totals.drafted}
              </p>
              <p className="mt-0.5 text-xs text-amber-900/80">
                Prepared or awaiting approval
              </p>
            </Tilt3DCard>

            <Tilt3DCard
              onClick={() =>
                setActiveSlice((s) => (s === "left" ? "all" : "left"))
              }
              style={{
                borderColor: activeSlice === "left" ? "#475569" : "#e2e8f0",
                background:
                  "linear-gradient(155deg, #ffffff 0%, #f8fafc 65%, #e2e8f0 100%)",
              }}
              className="rounded-2xl border p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                  Left to Start
                </span>
                <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-bold text-ink-soft shadow-xs ring-1 ring-line tabular-nums">
                  {pct(totals.left, grandTotal)}%
                </span>
              </div>
              <p className="display mt-1 text-3xl tabular-nums text-ink">
                {totals.left}
              </p>
              <p className="mt-0.5 text-xs text-ink-soft">
                Across active desks
              </p>
            </Tilt3DCard>

            <Tilt3DCard
              style={{
                borderColor: "#cbd5e1",
                background:
                  "linear-gradient(155deg, #ffffff 0%, #f0fdfa 75%, #ccfbf1 100%)",
              }}
              className="rounded-2xl border p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-sea">
                  Efficiency Trend
                </span>
                <span
                  style={{
                    backgroundColor:
                      efficiencyDeltaPct > 0
                        ? "#dcfce7"
                        : efficiencyDeltaPct < 0
                          ? "#fee2e2"
                          : "#f1f5f9",
                    color:
                      efficiencyDeltaPct > 0
                        ? "#166534"
                        : efficiencyDeltaPct < 0
                          ? "#991b1b"
                          : "#334155",
                  }}
                  className="rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
                >
                  {efficiencyDeltaPct > 0
                    ? `+${efficiencyDeltaPct}%`
                    : `${efficiencyDeltaPct}%`}
                </span>
              </div>
              <p className="display mt-1 text-2xl text-ink">
                {efficiencyLabel}
              </p>
              <p className="mt-1 text-xs text-ink-soft tabular-nums">
                {windowTotals.score} output pts · {activeRate}% portfolio active
              </p>
            </Tilt3DCard>
          </div>

          {/* Row 2: Exhaustive 15-Metric Practice Output Scorecard */}
          <div className="space-y-2.5 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Practice output scorecard
                </h3>
                <p className="text-xs text-ink-soft">
                  {selectedMemberName} · {periodDescription} (
                  {windowTotals.totalActions} recorded actions)
                </p>
              </div>
              {selectedMemberId !== "all" ? (
                <button
                  type="button"
                  onClick={() => setSelectedMemberId("all")}
                  className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-sea hover:bg-sand/40"
                >
                  Reset to all members
                </button>
              ) : null}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {scorecardItems.map((item) => (
                <Tilt3DCard
                  key={item.label}
                  style={{
                    background: item.bg,
                    borderColor: "rgba(15, 23, 42, 0.08)",
                  }}
                  className="rounded-2xl border px-3.5 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-ink-soft">
                      {item.label}
                    </span>
                    <span
                      style={{
                        backgroundColor: item.accent,
                        boxShadow: `0 0 10px ${item.accent}88`,
                      }}
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                    />
                  </div>
                  <p className="display mt-1 text-2xl tabular-nums text-ink">
                    {item.value}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-soft">
                    {item.sub}
                  </p>
                </Tilt3DCard>
              ))}
            </div>
          </div>

          {/* Row 3: Interactive 3D Isometric Extruded Bar Stage (Bars Only) */}
          <div
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = (e.clientX - rect.left) / rect.width;
              const y = (e.clientY - rect.top) / rect.height;
              setStageTilt({
                rx: (0.5 - y) * 3,
                ry: (x - 0.5) * 4,
              });
            }}
            onMouseLeave={() => setStageTilt({ rx: 0, ry: 0 })}
            style={{
              background:
                "linear-gradient(175deg, #ffffff 0%, #f4faf8 55%, #eef7f5 100%)",
              boxShadow:
                "0 22px 46px -28px rgba(4, 47, 46, 0.25), inset 0 1px 0 rgba(255,255,255,0.95)",
              transform: `perspective(1200px) rotateX(${stageTilt.rx.toFixed(2)}deg) rotateY(${stageTilt.ry.toFixed(2)}deg)`,
              transition: "transform 220ms ease-out",
            }}
            className="rounded-3xl border border-line/90 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  {activeLens.label} · {GRANULARITY_LABELS[granularity].short}{" "}
                  3D progress
                </h3>
                <p className="text-xs text-ink-soft">
                  Move cursor across columns to elevate 3D bars and inspect
                  exact breakdown
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.keys(LENS_CONFIG) as ChartLens[]).map((lensKey) => (
                  <button
                    key={lensKey}
                    type="button"
                    onClick={() => setChartLens(lensKey)}
                    style={
                      chartLens === lensKey
                        ? {
                            background:
                              "linear-gradient(180deg, #14b8a6 0%, #0f766e 100%)",
                            color: "#ffffff",
                            borderColor: "#0f766e",
                            boxShadow:
                              "0 6px 14px -6px rgba(15, 118, 110, 0.55)",
                          }
                        : {
                            backgroundColor: "#ffffff",
                            color: "#475569",
                            borderColor: "#cbd5e1",
                          }
                    }
                    className="rounded-full border px-2.5 py-1 text-[11px] font-semibold transition"
                  >
                    {LENS_CONFIG[lensKey].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Period Inspector Strip */}
            {inspectedBucket ? (
              <div
                style={{
                  background: "rgba(255, 255, 255, 0.88)",
                  backdropFilter: "blur(10px)",
                  boxShadow: "0 8px 20px -14px rgba(4, 47, 46, 0.25)",
                }}
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/80 px-4 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ink">
                    {inspectedBucket.fullLabel}
                  </span>
                  <span
                    style={{
                      background:
                        "linear-gradient(180deg, #ccfbf1 0%, #99f6e4 100%)",
                      color: "#115e59",
                    }}
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums"
                  >
                    Score {inspectedBucket.score}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-ink-soft">
                  <span>
                    <strong className="text-emerald-800">
                      {inspectedBucket.sa_submitted}/{inspectedBucket.sa_drafted}
                    </strong>{" "}
                    SA
                  </span>
                  <span>
                    <strong className="text-sky-800">
                      {inspectedBucket.ct_submitted}/{inspectedBucket.ct_drafted}
                    </strong>{" "}
                    CT/Accts
                  </span>
                  <span>
                    <strong className="text-indigo-800">
                      {inspectedBucket.vat_submitted}/{inspectedBucket.vat_drafted}
                    </strong>{" "}
                    VAT
                  </span>
                  <span>
                    <strong className="text-emerald-700">
                      {inspectedBucket.payroll_run}
                    </strong>{" "}
                    payroll ·{" "}
                    <strong className="text-amber-700">
                      {inspectedBucket.employee_added}
                    </strong>{" "}
                    emp
                  </span>
                  <span>
                    <strong className="text-violet-700">
                      {inspectedBucket.letter}
                    </strong>{" "}
                    letters ·{" "}
                    <strong className="text-sky-700">
                      {inspectedBucket.invoice}
                    </strong>{" "}
                    inv
                  </span>
                  <span>
                    <strong className="text-indigo-700">
                      {inspectedBucket.confirmation_statement}
                    </strong>{" "}
                    CS01 ·{" "}
                    <strong className="text-rose-700">
                      {inspectedBucket.company_formed}
                    </strong>{" "}
                    formed
                  </span>
                </div>
              </div>
            ) : null}

            {/* Legend */}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-ink-soft">
              {activeLens.series.map((s) => (
                <span
                  key={String(s.key)}
                  className="inline-flex items-center gap-1.5"
                >
                  <span
                    style={{
                      background: `linear-gradient(135deg, ${s.capColor} 0%, ${s.swatch} 100%)`,
                      boxShadow: `0 2px 6px ${s.swatch}55`,
                    }}
                    className="h-3 w-3 rounded-[4px]"
                  />
                  {s.name}
                </span>
              ))}
            </div>

            {/* Responsive 3D Isometric SVG Chart (Bars Only) */}
            <div className="mt-2 w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="h-auto w-full min-w-[580px]"
                role="img"
                aria-label={`${activeLens.label} ${granularity} 3D chart`}
              >
                <defs>
                  <linearGradient id="ht3dFloor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#f8fafc" stopOpacity="0.02" />
                  </linearGradient>

                  {activeLens.series.map((s) => (
                    <linearGradient
                      key={`grad-${String(s.key)}`}
                      id={`ht3dFront-${String(s.key)}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={s.frontTop} />
                      <stop offset="100%" stopColor={s.frontBottom} />
                    </linearGradient>
                  ))}
                </defs>

                <polygon
                  points={`${padL},${padT + plotH} ${chartW - padR},${padT + plotH} ${chartW - padR + dx + 6},${padT + plotH - dy - 4} ${padL + dx + 6},${padT + plotH - dy - 4}`}
                  fill="url(#ht3dFloor)"
                />

                {yTicks.map((tick) => {
                  const y = padT + plotH - (tick / yMax) * plotH;
                  return (
                    <g key={tick}>
                      <line
                        x1={padL + dx}
                        y1={y - dy}
                        x2={chartW - padR + dx}
                        y2={y - dy}
                        stroke={tick === 0 ? "#cbd5e1" : "#e2e8f0"}
                        strokeDasharray={tick === 0 ? undefined : "3 4"}
                        strokeWidth="1"
                      />
                      <line
                        x1={padL}
                        y1={y}
                        x2={padL + dx}
                        y2={y - dy}
                        stroke="#cbd5e1"
                        strokeWidth="1"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#64748b"
                        fontSize="10"
                        fontWeight="600"
                      >
                        {Math.round(tick)}
                      </text>
                    </g>
                  );
                })}

                {buckets.map((bk, idx) => {
                  const slotX = padL + idx * slotW;
                  const isActive = activeBucketIdx === idx;
                  const groupW =
                    seriesCount * barW + (seriesCount - 1) * barGap;
                  const startX = slotX + (slotW - groupW) / 2;
                  const liftY = isActive ? -5 : 0;

                  return (
                    <g
                      key={bk.key}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onClick={() => setHoveredIdx(idx)}
                    >
                      <rect
                        x={slotX + 3}
                        y={padT - 4}
                        width={Math.max(4, slotW - 6)}
                        height={plotH + 6}
                        rx="10"
                        fill={
                          isActive
                            ? "rgba(20, 184, 166, 0.09)"
                            : "transparent"
                        }
                      />

                      {activeLens.series.map((s, sIdx) => {
                        const val = Number(bk[s.key] ?? 0);
                        const bx = startX + sIdx * (barW + barGap);
                        const baseY = padT + plotH;

                        if (val <= 0) {
                          return (
                            <polygon
                              key={String(s.key)}
                              points={`${bx},${baseY} ${bx + barW},${baseY} ${bx + barW + dx * 0.7},${baseY - dy * 0.7} ${bx + dx * 0.7},${baseY - dy * 0.7}`}
                              fill="#e2e8f0"
                              opacity="0.7"
                            />
                          );
                        }

                        const barH = Math.max(10, (val / yMax) * plotH);
                        const by = baseY - barH + liftY;

                        return (
                          <g
                            key={String(s.key)}
                            style={{
                              transition:
                                "all 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                            }}
                          >
                            <ellipse
                              cx={bx + barW / 2 + 4}
                              cy={baseY + 2}
                              rx={barW * 0.75}
                              ry={3.5}
                              fill="rgba(15, 23, 42, 0.14)"
                            />
                            <polygon
                              points={`${bx + barW},${by} ${bx + barW + dx},${by - dy} ${bx + barW + dx},${baseY - dy} ${bx + barW},${baseY}`}
                              fill={s.sideColor}
                            />
                            <rect
                              x={bx}
                              y={by}
                              width={barW}
                              height={baseY - by}
                              fill={`url(#ht3dFront-${String(s.key)})`}
                            />
                            <rect
                              x={bx + 1.5}
                              y={by + 1}
                              width={Math.max(2, barW * 0.22)}
                              height={Math.max(2, baseY - by - 2)}
                              fill="rgba(255,255,255,0.28)"
                            />
                            <polygon
                              points={`${bx},${by} ${bx + dx},${by - dy} ${bx + barW + dx},${by - dy} ${bx + barW},${by}`}
                              fill={s.capColor}
                            />
                            <text
                              x={bx + barW / 2 + dx * 0.4}
                              y={by - dy - 5}
                              textAnchor="middle"
                              fill="#0f172a"
                              fontSize="9.5"
                              fontWeight="800"
                            >
                              {val}
                            </text>
                          </g>
                        );
                      })}

                      <text
                        x={slotX + slotW / 2}
                        y={chartH - 12}
                        textAnchor="middle"
                        fill={isActive ? "#0f766e" : "#64748b"}
                        fontSize="10"
                        fontWeight={isActive ? "800" : "600"}
                      >
                        {bk.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Row 4: Interactive 3D Donut + Clickable Desk Performance Breakdown */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              alignItems: "center",
              gap: "28px",
            }}
            className="border-t border-line pt-6"
          >
            <div
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = (e.clientX - rect.left) / rect.width;
                const y = (e.clientY - rect.top) / rect.height;
                setDonutTilt({
                  rx: 38 + (0.5 - y) * 20,
                  ry: (x - 0.5) * 24,
                });
              }}
              onMouseLeave={() => setDonutTilt({ rx: 46, ry: -6 })}
              className="flex flex-col items-center rounded-3xl border border-line/70 bg-gradient-to-b from-white to-sand/30 px-4 py-6"
            >
              <div
                style={{
                  perspective: "800px",
                  width: "210px",
                  height: "190px",
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    bottom: "10px",
                    width: "152px",
                    height: "44px",
                    borderRadius: "9999px",
                    background:
                      "radial-gradient(ellipse at center, rgba(4,47,46,0.22) 0%, rgba(4,47,46,0) 72%)",
                    filter: "blur(6px)",
                  }}
                />
                <div
                  style={{
                    position: "relative",
                    width: "176px",
                    height: "176px",
                    transform: `rotateX(${donutTilt.rx.toFixed(1)}deg) rotateY(${donutTilt.ry.toFixed(1)}deg)`,
                    transformStyle: "preserve-3d",
                    transition: "transform 160ms ease-out",
                  }}
                >
                  {[14, 12, 10, 8, 6, 4, 2].map((depth) => (
                    <svg
                      key={depth}
                      viewBox="0 0 160 160"
                      style={{
                        position: "absolute",
                        inset: 0,
                        transform: `translateZ(-${depth}px)`,
                      }}
                      className="h-full w-full -rotate-90"
                      aria-hidden="true"
                    >
                      <circle
                        cx="80"
                        cy="80"
                        r={r}
                        fill="none"
                        stroke="#94a3b8"
                        strokeWidth="20"
                        opacity="0.7"
                      />
                      {grandTotal > 0 ? (
                        <>
                          <circle
                            cx="80"
                            cy="80"
                            r={r}
                            fill="none"
                            stroke="#115e59"
                            strokeWidth="20"
                            strokeDasharray={`${doneLen} ${C}`}
                            strokeDashoffset={0}
                          />
                          <circle
                            cx="80"
                            cy="80"
                            r={r}
                            fill="none"
                            stroke="#b45309"
                            strokeWidth="20"
                            strokeDasharray={`${draftedLen} ${C}`}
                            strokeDashoffset={-doneLen}
                          />
                          <circle
                            cx="80"
                            cy="80"
                            r={r}
                            fill="none"
                            stroke="#94a3b8"
                            strokeWidth="20"
                            strokeDasharray={`${leftLen} ${C}`}
                            strokeDashoffset={-(doneLen + draftedLen)}
                          />
                        </>
                      ) : null}
                    </svg>
                  ))}

                  <svg
                    viewBox="0 0 160 160"
                    style={{
                      position: "absolute",
                      inset: 0,
                      transform: "translateZ(1px)",
                    }}
                    className="h-full w-full -rotate-90"
                    role="img"
                    aria-label={`3D Practice filing status: ${totals.done} done, ${totals.drafted} drafted, ${totals.left} left`}
                  >
                    <circle
                      cx="80"
                      cy="80"
                      r={r}
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth="20"
                    />
                    {grandTotal > 0 ? (
                      <>
                        <circle
                          cx="80"
                          cy="80"
                          r={r}
                          fill="none"
                          stroke="#14b8a6"
                          strokeWidth={activeSlice === "done" ? "24" : "20"}
                          strokeDasharray={`${doneLen} ${C}`}
                          strokeDashoffset={0}
                          className="cursor-pointer transition-all duration-300"
                          onClick={() =>
                            setActiveSlice((s) =>
                              s === "done" ? "all" : "done",
                            )
                          }
                        />
                        <circle
                          cx="80"
                          cy="80"
                          r={r}
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth={activeSlice === "drafted" ? "24" : "20"}
                          strokeDasharray={`${draftedLen} ${C}`}
                          strokeDashoffset={-doneLen}
                          className="cursor-pointer transition-all duration-300"
                          onClick={() =>
                            setActiveSlice((s) =>
                              s === "drafted" ? "all" : "drafted",
                            )
                          }
                        />
                        <circle
                          cx="80"
                          cy="80"
                          r={r}
                          fill="none"
                          stroke="#cbd5e1"
                          strokeWidth={activeSlice === "left" ? "24" : "20"}
                          strokeDasharray={`${leftLen} ${C}`}
                          strokeDashoffset={-(doneLen + draftedLen)}
                          className="cursor-pointer transition-all duration-300"
                          onClick={() =>
                            setActiveSlice((s) =>
                              s === "left" ? "all" : "left",
                            )
                          }
                        />
                      </>
                    ) : null}
                  </svg>
                </div>

                <div
                  style={{
                    pointerEvents: "none",
                    position: "absolute",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    transform: "translateY(-8px)",
                  }}
                >
                  <span className="display text-3xl tabular-nums text-ink drop-shadow-xs">
                    {centerCount}
                  </span>
                  <span className="text-[11px] font-semibold text-ink-soft">
                    {centerLabel}
                  </span>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap justify-center gap-3 text-xs text-ink-soft">
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlice((s) => (s === "done" ? "all" : "done"))
                  }
                  className="inline-flex items-center gap-1.5 font-semibold hover:text-ink"
                >
                  <span
                    style={{
                      background:
                        "linear-gradient(135deg, #5eead4 0%, #0f766e 100%)",
                    }}
                    className="h-2.5 w-2.5 rounded-full"
                  />
                  Done
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlice((s) => (s === "drafted" ? "all" : "drafted"))
                  }
                  className="inline-flex items-center gap-1.5 font-semibold hover:text-ink"
                >
                  <span
                    style={{
                      background:
                        "linear-gradient(135deg, #fde68a 0%, #d97706 100%)",
                    }}
                    className="h-2.5 w-2.5 rounded-full"
                  />
                  Drafted
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlice((s) => (s === "left" ? "all" : "left"))
                  }
                  className="inline-flex items-center gap-1.5 font-semibold hover:text-ink"
                >
                  <span
                    style={{ backgroundColor: "#cbd5e1" }}
                    className="h-2.5 w-2.5 rounded-full"
                  />
                  Left
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-ink-soft">
                Move cursor to tilt · click any slice to inspect
              </p>
            </div>

            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Desk performance breakdown
                  </h3>
                  <p className="text-xs text-ink-soft">
                    Click any desk card to see which accounts are done, drafted
                    or left
                  </p>
                </div>
                <span className="text-xs font-semibold text-sea">
                  Click card to expand
                </span>
              </div>
              {desks.map((d) => {
                const total = d.done + d.drafted + d.left;
                const pDone = pct(d.done, total);
                const pDraft = pct(d.drafted, total);
                const pLeft = total > 0 ? Math.max(0, 100 - pDone - pDraft) : 0;
                const progressRate = pct(d.done + d.drafted, total);
                const isExpanded = expandedDeskId === d.id;
                const accounts = d.accounts ?? [];
                const visibleAccounts =
                  deskFilter === "all"
                    ? accounts
                    : accounts.filter((a) => a.status === deskFilter);

                return (
                  <div
                    key={d.id}
                    style={
                      isExpanded
                        ? {
                            borderColor: "#0f766e",
                            boxShadow:
                              "0 12px 26px -18px rgba(15, 118, 110, 0.45)",
                          }
                        : undefined
                    }
                    className="rounded-2xl border border-line/80 bg-white transition"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedDeskId(null);
                        } else {
                          setExpandedDeskId(d.id);
                          setDeskFilter("all");
                        }
                      }}
                      className="w-full space-y-2 px-4 py-3 text-left"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-bold text-ink">
                          <span>{d.label}</span>
                          <span className="text-[10px] font-semibold text-ink-soft">
                            {isExpanded ? "▲" : "▼"}
                          </span>
                        </span>
                        <div className="flex items-center gap-3 tabular-nums text-ink-soft">
                          <span className="font-semibold text-emerald-800">
                            {d.done} done
                          </span>
                          <span className="font-semibold text-amber-800">
                            {d.drafted} drafted
                          </span>
                          <span>{d.left} left</span>
                          <span className="rounded-full bg-sand px-2.5 py-0.5 font-bold text-ink">
                            {progressRate}% active
                          </span>
                        </div>
                      </div>
                      <div
                        style={{
                          backgroundColor: "#e2e8f0",
                          height: "13px",
                          borderRadius: "9999px",
                          overflow: "hidden",
                          display: "flex",
                          width: "100%",
                          boxShadow:
                            "inset 0 2px 4px rgba(15, 23, 42, 0.16), 0 1px 0 rgba(255,255,255,0.9)",
                        }}
                      >
                        {total > 0 ? (
                          <>
                            {pDone > 0 ? (
                              <div
                                style={{
                                  width: `${pDone}%`,
                                  height: "100%",
                                  background:
                                    "linear-gradient(180deg, #5eead4 0%, #14b8a6 38%, #0f766e 100%)",
                                  boxShadow:
                                    "inset 0 1px 1px rgba(255,255,255,0.65)",
                                }}
                                title={`${d.done} done`}
                              />
                            ) : null}
                            {pDraft > 0 ? (
                              <div
                                style={{
                                  width: `${pDraft}%`,
                                  height: "100%",
                                  background:
                                    "linear-gradient(180deg, #fde68a 0%, #fbbf24 38%, #d97706 100%)",
                                  boxShadow:
                                    "inset 0 1px 1px rgba(255,255,255,0.65)",
                                }}
                                title={`${d.drafted} drafted`}
                              />
                            ) : null}
                            {pLeft > 0 ? (
                              <div
                                style={{
                                  width: `${pLeft}%`,
                                  height: "100%",
                                  background:
                                    "linear-gradient(180deg, #e2e8f0 0%, #cbd5e1 100%)",
                                }}
                                title={`${d.left} left`}
                              />
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </button>

                    {isExpanded ? (
                      <div className="border-t border-line/70 bg-sand/15 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(
                              [
                                { id: "all", label: `All (${accounts.length})` },
                                { id: "done", label: `Done (${d.done})` },
                                {
                                  id: "drafted",
                                  label: `Drafted (${d.drafted})`,
                                },
                                { id: "left", label: `Left (${d.left})` },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setDeskFilter(tab.id)}
                                style={
                                  deskFilter === tab.id
                                    ? {
                                        backgroundColor: "#0f766e",
                                        color: "#ffffff",
                                      }
                                    : {
                                        backgroundColor: "#ffffff",
                                        color: "#475569",
                                      }
                                }
                                className="rounded-full border border-line px-2.5 py-0.5 text-[11px] font-semibold transition"
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                          <Link
                            href={d.href}
                            className="text-[11px] font-bold text-sea hover:underline"
                          >
                            Open full desk →
                          </Link>
                        </div>

                        {visibleAccounts.length > 0 ? (
                          <div className="grid max-h-56 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                            {visibleAccounts.map((acc) => (
                              <Link
                                key={acc.id}
                                href={acc.href}
                                className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-white px-3 py-2 text-xs transition hover:border-sea hover:bg-sand/20"
                              >
                                <span className="truncate font-semibold text-ink">
                                  {acc.name}
                                </span>
                                <span
                                  style={
                                    acc.status === "done"
                                      ? {
                                          backgroundColor: "#dcfce7",
                                          color: "#166534",
                                        }
                                      : acc.status === "drafted"
                                        ? {
                                            backgroundColor: "#fef3c7",
                                            color: "#92400e",
                                          }
                                        : {
                                            backgroundColor: "#f1f5f9",
                                            color: "#475569",
                                          }
                                  }
                                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold capitalize"
                                >
                                  {acc.statusLabel}
                                </span>
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <p className="py-2 text-xs text-ink-soft">
                            No accounts in this status.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 5: Exhaustive Team Member Performance Matrix */}
          <div className="space-y-3 border-t border-line pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Team member performance matrix
                </h3>
                <p className="text-xs text-ink-soft">
                  {periodDescription} · F/D = Filed / Drafted · click any member
                  row to filter scorecard &amp; 3D charts
                </p>
              </div>
              <span className="rounded-full bg-sand px-3 py-1 text-[11px] font-bold text-ink">
                {memberRows.length}{" "}
                {memberRows.length === 1 ? "member" : "members"}
              </span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-line shadow-xs">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-sand/35 text-[10.5px] font-bold uppercase tracking-[0.05em] text-ink-soft">
                    <th className="px-3.5 py-3">Member</th>
                    <th className="px-2.5 py-3 text-right">SA (F/D)</th>
                    <th className="px-2.5 py-3 text-right">CT/Accts (F/D)</th>
                    <th className="px-2.5 py-3 text-right">VAT (F/D)</th>
                    <th className="px-2.5 py-3 text-right">Payroll / Emp</th>
                    <th className="px-2.5 py-3 text-right">CS01 / Form</th>
                    <th className="px-2.5 py-3 text-right">Let / Inv</th>
                    <th className="px-2.5 py-3 text-right">Email / Docs</th>
                    <th className="px-2.5 py-3 text-right">Clients</th>
                    <th className="px-3.5 py-3">Output Score</th>
                    <th className="px-3.5 py-3 text-right">1-Click Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70 bg-white">
                  {memberRows.map((member) => {
                    const isSelected = selectedMemberId === member.id;
                    const barPct =
                      member.score > 0
                        ? Math.max(
                            8,
                            Math.round((member.score / maxMemberScore) * 100),
                          )
                        : 0;
                    return (
                      <tr
                        key={member.id}
                        onClick={() =>
                          setSelectedMemberId((curr) =>
                            curr === member.id ? "all" : member.id,
                          )
                        }
                        style={
                          isSelected
                            ? { backgroundColor: "#f0fdfa" }
                            : undefined
                        }
                        className="cursor-pointer transition hover:bg-sand/25"
                      >
                        <td className="px-3.5 py-3">
                          <div className="font-bold text-ink">{member.name}</div>
                          <div className="text-[11px] text-ink-soft">
                            {member.role}
                          </div>
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums">
                          <span className="font-bold text-emerald-800">
                            {member.sa_submitted}
                          </span>
                          <span className="text-ink-soft">
                            /{member.sa_drafted}
                          </span>
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums">
                          <span className="font-bold text-sky-800">
                            {member.ct_submitted}
                          </span>
                          <span className="text-ink-soft">
                            /{member.ct_drafted}
                          </span>
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums">
                          <span className="font-bold text-indigo-800">
                            {member.vat_submitted}
                          </span>
                          <span className="text-ink-soft">
                            /{member.vat_drafted}
                          </span>
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums">
                          <span className="font-bold text-emerald-700">
                            {member.payroll_run}
                          </span>
                          <span className="text-ink-soft">
                            /{member.employee_added}
                          </span>
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums text-indigo-800">
                          {member.confirmation_statement}/{member.company_formed}
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums text-violet-800">
                          {member.letter}/{member.invoice}
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums text-ink-soft">
                          {member.email}/
                          {member.bank_book + member.document_upload}
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums text-ink-soft">
                          {member.clientsTouched}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2">
                            <div
                              style={{
                                height: "8px",
                                width: "86px",
                                borderRadius: "9999px",
                                backgroundColor: "#e2e8f0",
                                overflow: "hidden",
                                boxShadow:
                                  "inset 0 1px 3px rgba(15, 23, 42, 0.16)",
                              }}
                            >
                              {barPct > 0 ? (
                                <div
                                  style={{
                                    width: `${barPct}%`,
                                    height: "100%",
                                    background:
                                      "linear-gradient(180deg, #5eead4 0%, #14b8a6 45%, #0f766e 100%)",
                                    borderRadius: "9999px",
                                  }}
                                />
                              ) : null}
                            </div>
                            <span className="min-w-[28px] text-right font-bold tabular-nums text-ink">
                              {member.score}
                            </span>
                          </div>
                        </td>
                        <td
                          className="px-3.5 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => downloadReportCsv(member.id)}
                              className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-sea hover:text-sea"
                            >
                              CSV
                            </button>
                            <button
                              type="button"
                              onClick={() => openPrintableReport(member.id)}
                              style={{
                                backgroundColor: "#0f766e",
                                color: "#ffffff",
                              }}
                              className="rounded-full px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-90"
                            >
                              PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
