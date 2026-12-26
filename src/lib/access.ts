export type ModuleAccess =
  | "full"
  | "payroll"
  | "vat"
  | "corporation_tax"
  | "invoices"
  | "self_assessment"
  | "performance"
  | "admin"
  | "logs";

export const MODULE_ACCESS_OPTIONS: {
  value: ModuleAccess;
  label: string;
  blurb: string;
}[] = [
  {
    value: "full",
    label: "Full access",
    blurb: "All clients and every filing rail (owner / partner).",
  },
  {
    value: "payroll",
    label: "Payroll only",
    blurb: "PAYE / RTI for every client — no VAT or CT.",
  },
  {
    value: "vat",
    label: "VAT only",
    blurb: "MTD VAT for every client — no payroll or CT.",
  },
  {
    value: "corporation_tax",
    label: "Corporation Tax only",
    blurb: "CT600 for every client — no VAT or payroll.",
  },
  {
    value: "invoices",
    label: "Invoices only",
    blurb: "Create and manage client invoices — no tax filings.",
  },
  {
    value: "self_assessment",
    label: "Self Assessment only",
    blurb: "SA100 / personal tax for every client — no VAT, CT or payroll.",
  },
  {
    value: "performance",
    label: "Performance & Live View",
    blurb: "3D practice live view, efficiency metrics and member performance reports.",
  },
  {
    value: "admin",
    label: "Admin",
    blurb: "Tasks & internal team chat only — allocate tasks to team members, no tax filings.",
  },
  {
    value: "logs",
    label: "Logs",
    blurb: "See practice activity: who changed what, and for which client.",
  },
];

export type AppModule =
  | "overview"
  | "books"
  | "vat"
  | "self_assessment"
  | "corporation_tax"
  | "payroll"
  | "documents"
  | "tasks"
  | "communications"
  | "bank"
  | "invoices"
  | "performance"
  | "team"
  | "admin"
  | "clients";

const FULL: AppModule[] = [
  "overview",
  "books",
  "vat",
  "self_assessment",
  "corporation_tax",
  "payroll",
  "documents",
  "tasks",
  "bank",
  "invoices",
  "performance",
  "communications",
  "team",
  "admin",
  "clients",
];

const BY_ACCESS: Record<ModuleAccess, AppModule[]> = {
  full: FULL,
  payroll: [
    "overview",
    "payroll",
    "documents",
    "tasks",
    "communications",
    "clients",
  ],
  vat: ["overview", "vat", "documents", "tasks", "communications", "clients"],
  corporation_tax: [
    "overview",
    "corporation_tax",
    "documents",
    "tasks",
    "communications",
    "clients",
  ],
  invoices: [
    "overview",
    "invoices",
    "documents",
    "tasks",
    "communications",
    "clients",
  ],
  self_assessment: [
    "overview",
    "self_assessment",
    "documents",
    "tasks",
    "communications",
    "clients",
  ],
  performance: ["overview", "performance"],
  admin: ["overview", "tasks", "communications"],
  logs: ["overview"],
};

export function modulesForAccess(access: ModuleAccess): Set<AppModule> {
  return new Set(BY_ACCESS[access] ?? BY_ACCESS.full);
}

/** Team members may hold several modules (e.g. VAT + PAYE). "full" is exclusive. */
export function normaliseModuleAccesses(
  input: readonly ModuleAccess[] | null | undefined,
): ModuleAccess[] {
  const valid = new Set(MODULE_ACCESS_OPTIONS.map((o) => o.value));
  const list = [...new Set(input ?? [])].filter((v) => valid.has(v));
  const logs = list.includes("logs");
  if (list.includes("full")) return logs ? ["full", "logs"] : ["full"];
  return list;
}

/** Single legacy value kept in `module_access` (first module, or full). */
export function primaryModuleAccess(
  list: readonly ModuleAccess[] | null | undefined,
): ModuleAccess {
  const norm = normaliseModuleAccesses(list);
  if (norm.includes("full")) return "full";
  return norm.find((value) => value !== "logs") ?? norm[0] ?? "payroll";
}

const SHORT_MODULE_LABEL: Record<ModuleAccess, string> = {
  full: "Full access",
  payroll: "Payroll",
  vat: "VAT",
  corporation_tax: "Corporation Tax",
  invoices: "Invoices",
  self_assessment: "Self Assessment",
  performance: "Performance",
  admin: "Admin",
  logs: "Logs",
};

/** Practice logs stay with the account holder unless they grant Logs on invite. */
export function canViewPracticeLogs(session: {
  role: "owner" | "admin" | "practitioner" | "readonly";
  moduleAccesses: readonly ModuleAccess[];
}): boolean {
  if (session.role === "owner") return true;
  return session.moduleAccesses.includes("logs");
}

/** Human label for one or more modules, e.g. "Payroll + VAT" or "Full access". */
export function moduleAccessLabel(
  list: readonly ModuleAccess[] | null | undefined,
): string {
  const norm = normaliseModuleAccesses(list);
  if (norm.length === 0) return "No access";
  if (norm.includes("full")) return "Full access";
  return norm.map((v) => SHORT_MODULE_LABEL[v]).join(" + ");
}

export function canAccessModule(
  access: ModuleAccess | readonly ModuleAccess[],
  module: AppModule,
): boolean {
  const list = Array.isArray(access) ? access : [access as ModuleAccess];
  if (list.includes("full")) return true;
  return list.some((a) => modulesForAccess(a).has(module));
}

/**
 * Who may run a full Companies House refresh of the practice client list:
 * practice admin/owner, or a team member on the Companies / Corporation Tax desk.
 */
export function canRefreshCompaniesHouse(session: {
  role: "owner" | "admin" | "practitioner" | "readonly";
  moduleAccesses: ModuleAccess[];
}): boolean {
  if (session.role === "readonly") return false;
  if (session.role === "owner" || session.role === "admin") return true;
  return canAccessModule(session.moduleAccesses, "corporation_tax");
}

export function assertModuleAccess(
  access: ModuleAccess | readonly ModuleAccess[],
  module: AppModule,
): void {
  if (!canAccessModule(access, module)) {
    throw new Error("You do not have access to this module");
  }
}

/** Map client-tab keys → AppModule */
export function tabKeyToModule(key: string): AppModule {
  if (key === "self-assessment") return "self_assessment";
  if (key === "sa800") return "self_assessment";
  if (key === "corporation-tax" || key === "accounts-desk") {
    return "corporation_tax";
  }
  if (key === "time-fees") return "invoices";
  if (
    key === "aml" ||
    key === "engagement" ||
    key === "portal" ||
    key === "forms"
  ) {
    return "clients";
  }
  return key as AppModule;
}
