import type { DeskProfile } from "@/lib/desk-profile";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { moduleAccessLabel, normaliseModuleAccesses, type ModuleAccess } from "@/lib/access";

export type PracticeActivityKind =
  | "sa_submitted"
  | "sa_drafted"
  | "ct_submitted"
  | "ct_drafted"
  | "vat_submitted"
  | "vat_drafted"
  | "payroll_run"
  | "payroll_draft"
  | "employee_added"
  | "confirmation_statement"
  | "company_formed"
  | "letter"
  | "invoice"
  | "email"
  | "bank_book"
  | "document_upload"
  | "task_done"
  | "client_onboard"
  | "other";

export type PracticeActivityEvent = {
  /** ISO-8601 timestamp */
  at: string;
  kind: PracticeActivityKind;
  actorId: string | null;
  clientId: string | null;
  clientName?: string | null;
  summary: string;
  source: string;
  amountPence?: number;
};

export type PracticeMemberRoster = {
  /** Actual auth user_id when available (matches audit_events.actor_id & workLog.actorId) */
  id: string;
  /** Optional alternate membership row id for legacy lookups */
  memberRowId?: string;
  name: string;
  role: string;
};

type ClientLike = {
  id: string;
  name?: string | null;
  type?: string | null;
  createdAt?: string | Date | null;
  deskProfile?: DeskProfile | null;
};

type RawAuditRow = {
  at: string;
  actorId: string | null;
  action: string;
  entityType: string;
  clientId: string | null;
  detail: Record<string, unknown> | null;
};

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T12:00:00.000Z`;
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function classifyAuditAction(
  actionRaw: string,
  entityRaw: string,
  detail: Record<string, unknown> | null,
): PracticeActivityKind[] {
  const action = actionRaw.toLowerCase();
  const entity = entityRaw.toLowerCase();

  // 1. Companies House (CS01 & Company Formations)
  if (action.startsWith("ch.request") || entity === "ch_request") {
    const formType = String(
      detail?.formType ?? detail?.service ?? detail?.kind ?? "",
    ).toLowerCase();
    if (formType.includes("confirmation") || formType.includes("cs01")) {
      return ["confirmation_statement"];
    }
    if (formType.includes("incorporat") || formType.includes("formation")) {
      return ["company_formed"];
    }
    return ["ct_submitted"];
  }

  // 2. Self Assessment (SA100, SA800, MTD ITSA)
  if (
    action.startsWith("hmrc.sa100.submit") ||
    action.startsWith("sa800.submit") ||
    action.startsWith("hmrc.itsa.periodic")
  ) {
    return ["sa_submitted"];
  }
  if (
    action.startsWith("sa100.") ||
    action.startsWith("sa800.") ||
    action === "sa.prepare" ||
    action.startsWith("sa.taxpayer")
  ) {
    return ["sa_drafted"];
  }

  // 3. Company Accounts & CT600
  if (action.startsWith("hmrc.ct600.submit") || action.startsWith("ct600.submit")) {
    return ["ct_submitted"];
  }
  if (
    action.startsWith("ct600.") ||
    action.startsWith("accounts_comparatives.") ||
    action.startsWith("accounts.")
  ) {
    return ["ct_drafted"];
  }

  // 4. MTD VAT
  if (action.startsWith("hmrc.vat.submit") || action.startsWith("vat.submit")) {
    return ["vat_submitted"];
  }
  if (action.startsWith("vat.") || action.startsWith("hmrc.vat.")) {
    return ["vat_drafted"];
  }

  // 5. Payroll Runs & RTI FPS/EPS
  if (
    action === "payroll.run.finalise" ||
    action.startsWith("hmrc.rti.submit") ||
    action.startsWith("rti.submit")
  ) {
    return ["payroll_run"];
  }
  if (action === "payroll.pack.send") {
    return ["payroll_run", "email"];
  }
  if (
    action.startsWith("payroll.") ||
    action === "client.employer.enable"
  ) {
    return ["payroll_draft"];
  }

  // 6. Employees Added / Imported / Managed
  if (action.startsWith("employee.")) {
    return ["employee_added"];
  }

  // 7. Letters Drafted & Sent
  if (action === "letters.created" || action === "letters.amended") {
    return ["letter"];
  }
  if (action === "letters.sent") {
    return ["letter", "email"];
  }

  // 8. Invoices Created & Sent
  if (action === "invoice.emailed") {
    return ["invoice", "email"];
  }
  if (action === "invoice.created") {
    return ["invoice"];
  }

  // 9. Client Emails, Portal & Form Links
  if (
    action === "client.email.send" ||
    action === "forms.link_sent" ||
    action === "portal.sign_request_created" ||
    action === "portal.link_created" ||
    action.includes("email")
  ) {
    return ["email"];
  }

  // 10. Bank Statements, Ledger & Trial Balance
  if (
    action.startsWith("bank.") ||
    action.startsWith("trial_balance.") ||
    action.startsWith("ledger.")
  ) {
    return ["bank_book"];
  }

  // 11. Client Documents Uploaded / Copied
  if (action.startsWith("document.")) {
    return ["document_upload"];
  }

  // 12. Clients Onboarded
  if (action === "client.create") {
    return ["client_onboard"];
  }

  // Keep every other logged activity for the full report
  if (action.trim().length > 0) {
    return ["other"];
  }
  return [];
}

function formatAuditSummary(
  action: string,
  entityType: string,
  detail: Record<string, unknown> | null,
): string {
  const subject = typeof detail?.subject === "string" ? detail.subject : null;
  const title = typeof detail?.title === "string" ? detail.title : null;
  const name = typeof detail?.name === "string" ? detail.name : null;
  const cleanAction = action.replace(/[._]+/g, " ").trim();
  const label = cleanAction
    ? cleanAction.charAt(0).toUpperCase() + cleanAction.slice(1)
    : entityType || "Activity";
  if (subject) return `${label}: ${subject}`;
  if (title) return `${label}: ${title}`;
  if (name) return `${label}: ${name}`;
  return label;
}

/**
 * Loads the practice member roster keyed by actual auth `user_id` (so every team member's
 * `audit_events.actor_id` and `workLog.actorId` attribute accurately without duplicating the owner).
 */
export async function loadPracticeMemberRoster(params: {
  practiceId: string;
  currentUserId: string;
  currentEmail: string | null;
  currentRole: string;
}): Promise<{
  roster: PracticeMemberRoster[];
  idAliasMap: Map<string, string>;
}> {
  const { practiceId, currentUserId, currentEmail, currentRole } = params;
  const byUserId = new Map<string, PracticeMemberRoster>();
  const idAliasMap = new Map<string, string>();

  const ownerFallbackName =
    (currentEmail ?? "").split("@")[0] || "Practice Owner";

  byUserId.set(currentUserId, {
    id: currentUserId,
    name: ownerFallbackName,
    role: currentRole === "owner" ? "Owner" : "Admin",
  });
  idAliasMap.set(currentUserId, currentUserId);

  if (isSupabaseConfigured()) {
    try {
      const { createClient } = await import("@/lib/supabase/server");
      const supabase = await createClient();
      const { data } = await supabase
        .from("practice_members")
        .select(
          "id, user_id, email, display_name, role, module_access, module_accesses",
        )
        .eq("practice_id", practiceId)
        .order("created_at", { ascending: true });

      for (const row of data ?? []) {
        const uid = (row.user_id as string | null) ?? (row.id as string);
        const rowId = row.id as string;
        const rawAccesses = Array.isArray(row.module_accesses)
          ? (row.module_accesses as ModuleAccess[])
          : row.module_access
            ? ([row.module_access as ModuleAccess] as ModuleAccess[])
            : (["full"] as ModuleAccess[]);
        const norm = normaliseModuleAccesses(rawAccesses);
        const roleLabel =
          row.role === "owner"
            ? "Owner"
            : moduleAccessLabel(norm.length ? norm : ["full"]);
        const displayName =
          (typeof row.display_name === "string" &&
          row.display_name.trim().length > 0 &&
          row.display_name.trim().toLowerCase() !== "member"
            ? row.display_name.trim()
            : null) ??
          (typeof row.email === "string" && row.email.includes("@")
            ? row.email.split("@")[0]
            : null) ??
          (uid === currentUserId ? ownerFallbackName : "Team member");

        byUserId.set(uid, {
          id: uid,
          memberRowId: rowId,
          name: displayName,
          role: roleLabel,
        });
        idAliasMap.set(uid, uid);
        if (rowId) idAliasMap.set(rowId, uid);
      }
    } catch {
      /* fallback below */
    }
  } else {
    try {
      const { memoryStore } = await import("@/server/demo/store");
      for (const tm of memoryStore.teamMembers) {
        if (tm.practiceId !== practiceId || !tm.active) continue;
        byUserId.set(tm.id, {
          id: tm.id,
          name: tm.name,
          role: moduleAccessLabel(tm.moduleAccesses),
        });
        idAliasMap.set(tm.id, tm.id);
      }
    } catch {
      /* ignore */
    }
  }

  return {
    roster: Array.from(byUserId.values()),
    idAliasMap,
  };
}

async function fetchAuditRows(
  practiceId: string,
  limit = 2500,
): Promise<RawAuditRow[]> {
  if (isDemoMode()) {
    try {
      const { demoStore } = await import("@/server/demo/store");
      return demoStore.auditEvents
        .filter((e) => e.practiceId === practiceId)
        .slice(-limit)
        .map((e) => ({
          at: toIso(e.createdAt) ?? new Date().toISOString(),
          actorId: typeof e.actorId === "string" ? e.actorId : null,
          action: String(e.action ?? ""),
          entityType: String(e.entityType ?? ""),
          clientId: typeof e.clientId === "string" ? e.clientId : null,
          detail:
            e.detail && typeof e.detail === "object"
              ? (e.detail as Record<string, unknown>)
              : null,
        }));
    } catch {
      return [];
    }
  }

  if (isSupabaseConfigured()) {
    try {
      const { createClient } = await import("@/lib/supabase/server");
      const supabase = await createClient();
      const { data } = await supabase
        .from("audit_events")
        .select("created_at, actor_id, action, entity_type, client_id, detail")
        .eq("practice_id", practiceId)
        .order("created_at", { ascending: false })
        .limit(limit);
      return (data ?? []).map((e) => ({
        at: toIso(e.created_at) ?? new Date().toISOString(),
        actorId: (e.actor_id as string | null) ?? null,
        action: String(e.action ?? ""),
        entityType: String(e.entity_type ?? ""),
        clientId: (e.client_id as string | null) ?? null,
        detail:
          e.detail && typeof e.detail === "object"
            ? (e.detail as Record<string, unknown>)
            : null,
      }));
    } catch {
      return [];
    }
  }

  try {
    const { getDb, hasDatabase } = await import("@/server/db");
    if (!hasDatabase()) return [];
    const { desc, eq } = await import("drizzle-orm");
    const { auditEvents } = await import("@/server/db/schema");
    const rows = await getDb()
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.practiceId, practiceId))
      .orderBy(desc(auditEvents.createdAt))
      .limit(limit);
    return rows.map((e) => ({
      at: toIso(e.createdAt) ?? new Date().toISOString(),
      actorId: e.actorId ?? null,
      action: e.action,
      entityType: e.entityType,
      clientId: e.clientId ?? null,
      detail:
        e.detail && typeof e.detail === "object"
          ? (e.detail as Record<string, unknown>)
          : null,
    }));
  } catch {
    return [];
  }
}

async function fetchCompaniesHouseActivity(
  practiceId: string,
  fallbackActorId: string,
): Promise<PracticeActivityEvent[]> {
  const out: PracticeActivityEvent[] = [];

  if (isSupabaseConfigured()) {
    try {
      const { createClient } = await import("@/lib/supabase/server");
      const supabase = await createClient();

      const { data: csRows } = await supabase
        .from("confirmation_statement_filings")
        .select("id, status, created_at, updated_at")
        .eq("practice_id", practiceId)
        .limit(500);
      for (const r of csRows ?? []) {
        const status = String(r.status ?? "").toLowerCase();
        if (
          status === "submitted" ||
          status === "accepted" ||
          status === "filed"
        ) {
          const at = toIso(r.updated_at ?? r.created_at);
          if (at) {
            out.push({
              at,
              kind: "confirmation_statement",
              actorId: fallbackActorId,
              clientId: null,
              summary: "Confirmation statement (CS01) submitted",
              source: "Companies House",
            });
          }
        }
      }

      const { data: reqRows } = await supabase
        .from("ch_requests")
        .select("id, form_type, status, created_at, updated_at, client_id")
        .eq("practice_id", practiceId)
        .limit(500);
      for (const r of reqRows ?? []) {
        const ft = String(r.form_type ?? "").toLowerCase();
        const st = String(r.status ?? "").toLowerCase();
        const at = toIso(r.updated_at ?? r.created_at);
        if (!at) continue;
        if (st === "cancelled" || st === "rejected") continue;
        if (ft.includes("incorporat") || ft.includes("formation")) {
          out.push({
            at,
            kind: "company_formed",
            actorId: fallbackActorId,
            clientId: (r.client_id as string | null) ?? null,
            summary: `Company formation (${String(r.form_type ?? "incorporation")})`,
            source: "Companies House",
          });
        } else if (ft.includes("confirmation") || ft.includes("cs01")) {
          out.push({
            at,
            kind: "confirmation_statement",
            actorId: fallbackActorId,
            clientId: (r.client_id as string | null) ?? null,
            summary: "Confirmation statement (CS01) filed",
            source: "Companies House",
          });
        }
      }
    } catch {
      /* tables may not exist in all environments */
    }
  }

  return out;
}

export async function loadPracticePerformanceEvents(params: {
  practiceId: string;
  defaultActorId: string;
  clients: ClientLike[];
  idAliasMap: Map<string, string>;
}): Promise<PracticeActivityEvent[]> {
  const { practiceId, defaultActorId, clients, idAliasMap } = params;

  const [auditRows, chEvents, invoices, tasks] = await Promise.all([
    fetchAuditRows(practiceId),
    fetchCompaniesHouseActivity(practiceId, defaultActorId),
    import("@/server/actions/invoices")
      .then((m) => m.listPracticeInvoices())
      .catch(() => []),
    import("@/server/actions/tasks")
      .then((m) => m.listPracticeTasks())
      .catch(() => []),
  ]);

  const clientNameById = new Map<string, string>();
  const clientTypeById = new Map<string, string>();
  for (const c of clients) {
    if (c.name) clientNameById.set(c.id, c.name);
    if (c.type) clientTypeById.set(c.id, c.type);
  }

  const events: PracticeActivityEvent[] = [];
  const dedupe = new Set<string>();

  const resolveActor = (actorId: string | null | undefined): string => {
    if (actorId && idAliasMap.has(actorId)) return idAliasMap.get(actorId)!;
    return defaultActorId;
  };

  const pushEvent = (ev: PracticeActivityEvent) => {
    const minuteKey = ev.at.slice(0, 16);
    const key = `${ev.kind}|${minuteKey}|${ev.clientId ?? ""}|${ev.summary.slice(0, 32)}`;
    if (dedupe.has(key)) return;
    dedupe.add(key);
    events.push({
      ...ev,
      actorId: resolveActor(ev.actorId),
      clientName:
        ev.clientName ??
        (ev.clientId ? clientNameById.get(ev.clientId) ?? null : null),
    });
  };

  // 1. Audit events (full actor attribution across SA, CT600, VAT, Payroll, Employees, CH, Letters, Invoices, Docs, Bank)
  for (const row of auditRows) {
    const kinds = classifyAuditAction(row.action, row.entityType, row.detail);
    const summary = formatAuditSummary(row.action, row.entityType, row.detail);
    for (const kind of kinds) {
      pushEvent({
        at: row.at,
        kind,
        actorId: row.actorId,
        clientId: row.clientId,
        summary,
        source: "Audit log",
      });
    }
  }

  // 2. Client desk workLog + letters + onboarding timestamps
  for (const c of clients) {
    const isPersonal =
      c.type === "sole_trader" || c.type === "partnership";
    const createdAt = toIso(c.createdAt);
    if (createdAt) {
      pushEvent({
        at: createdAt,
        kind: "client_onboard",
        actorId: defaultActorId,
        clientId: c.id,
        clientName: c.name ?? null,
        summary: `Client onboarded: ${c.name ?? "Client"}`,
        source: "Clients",
      });
    }

    const letters = c.deskProfile?.clientLetters ?? [];
    for (const letter of letters) {
      const created = toIso(letter.createdAt);
      const lastActor =
        letter.activity?.[letter.activity.length - 1]?.actorId ?? null;
      if (created) {
        pushEvent({
          at: created,
          kind: "letter",
          actorId: lastActor,
          clientId: c.id,
          clientName: c.name ?? null,
          summary: `Letter drafted: ${letter.title || "Client letter"}`,
          source: "Letters",
        });
      }
      if (letter.status === "sent") {
        const sentAt = toIso(letter.sentAt ?? letter.updatedAt);
        if (sentAt) {
          pushEvent({
            at: sentAt,
            kind: "email",
            actorId: lastActor,
            clientId: c.id,
            clientName: c.name ?? null,
            summary: `Letter emailed: ${letter.title || "Client letter"}`,
            source: "Letters",
          });
        }
      }
    }

    const logs = c.deskProfile?.workLog ?? [];
    for (const entry of logs) {
      const at = toIso(entry.at);
      if (!at) continue;
      const rawSummary =
        [entry.label, entry.detail]
          .filter(
            (s): s is string => typeof s === "string" && s.trim().length > 0,
          )
          .join(" · ") || "Desk activity";
      const text = rawSummary.toLowerCase();
      const isSubmit = /submit|filed|accepted|completed|finalis/.test(text);

      let kind: PracticeActivityKind = "other";
      if (/confirmation\s*statement|cs01/.test(text)) {
        kind = "confirmation_statement";
      } else if (/incorporat|company\s*form/.test(text)) {
        kind = "company_formed";
      } else if (/employee|starter|leaver/.test(text)) {
        kind = "employee_added";
      } else if (/payroll|paye|rti|fps|eps|payslip/.test(text)) {
        kind = isSubmit ? "payroll_run" : "payroll_draft";
      } else if (/\bvat\b|mtd/.test(text)) {
        kind = isSubmit ? "vat_submitted" : "vat_drafted";
      } else if (/sa100|sa800|self\s*assessment|personal\s*tax/.test(text)) {
        kind = isSubmit ? "sa_submitted" : "sa_drafted";
      } else if (/ct600|corporation\s*tax|accounts|balance\s*sheet|ixbrl/.test(text)) {
        kind = isSubmit ? "ct_submitted" : "ct_drafted";
      } else if (/letter/.test(text)) {
        kind = "letter";
      } else if (/invoice/.test(text)) {
        kind = "invoice";
      } else if (/email/.test(text)) {
        kind = "email";
      } else if (/bank|statement|ledger|trial\s*balance/.test(text)) {
        kind = "bank_book";
      } else if (/document|upload/.test(text)) {
        kind = "document_upload";
      } else if (isSubmit) {
        kind = isPersonal ? "sa_submitted" : "ct_submitted";
      } else if (/draft|prepared|progress|approval/.test(text)) {
        kind = isPersonal ? "sa_drafted" : "ct_drafted";
      }

      pushEvent({
        at,
        kind,
        actorId: entry.actorId ?? null,
        clientId: c.id,
        clientName: c.name ?? null,
        summary: rawSummary,
        source: "Desk log",
      });
    }
  }

  // 3. Practice invoices (sent / due / paid)
  for (const inv of invoices) {
    const status = String(inv.status ?? "").toLowerCase();
    if (status === "void") continue;
    const at = toIso(inv.createdAt ?? inv.issueDate);
    if (!at) continue;
    if (status === "sent" || status === "due" || status === "paid") {
      const invNum = inv.invoiceNumber ? ` ${inv.invoiceNumber}` : "";
      pushEvent({
        at,
        kind: "invoice",
        actorId: defaultActorId,
        clientId: inv.clientId ?? null,
        summary: `Invoice${invNum} (${status})`,
        source: "Invoices",
        amountPence: typeof inv.totalPence === "number" ? inv.totalPence : 0,
      });
    }
  }

  // 4. Companies House CS01 & formations
  for (const ev of chEvents) {
    pushEvent(ev);
  }

  // 5. Practice tasks completed
  for (const t of tasks) {
    if (String(t.status ?? "").toLowerCase() !== "done") continue;
    const at = toIso(t.updatedAt ?? t.createdAt);
    if (!at) continue;
    pushEvent({
      at,
      kind: "task_done",
      actorId: t.assigneeUserId ?? defaultActorId,
      clientId: t.clientId ?? null,
      clientName: t.clientName ?? null,
      summary: `Task completed: ${t.title || "Practice task"}`,
      source: "Tasks",
    });
  }

  events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return events;
}
