"use server";

import { desc, eq } from "drizzle-orm";
import { requireSession } from "@/server/auth/session";
import { getDb } from "@/server/db";
import {
  auditEvents,
  clients,
  supportTickets,
} from "@/server/db/schema";
import { canViewPracticeLogs } from "@/lib/access";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import {
  describePracticeLog,
  practiceLogActorLabel,
  practiceLogTypeLabel,
} from "@/lib/practice-log-summary";

export type PracticeLogRow = {
  id: string;
  at: string;
  source: string;
  actor: string | null;
  summary: string;
  detail?: string | null;
  clientName?: string | null;
};

function assertCanViewLogs(session: {
  role: "owner" | "admin" | "practitioner" | "readonly";
  moduleAccesses: readonly import("@/lib/access").ModuleAccess[];
}) {
  if (!canViewPracticeLogs(session)) {
    throw new Error("Logs are only available to the account holder.");
  }
}

const PRACTICE_LOG_PAGE_SIZE = 25;

function logRow(input: {
  id: string;
  at: string;
  action: string;
  entityType: string;
  actorId: string | null;
  detail: unknown;
  clientId: string | null;
  clientNames: Map<string, string>;
  actorLabels: Map<string, string>;
}): PracticeLogRow {
  const described = describePracticeLog(
    input.action,
    input.entityType,
    input.detail,
  );
  return {
    id: input.id,
    at: input.at,
    source: practiceLogTypeLabel(input.entityType),
    actor: practiceLogActorLabel(input.actorId, input.actorLabels),
    summary: described.summary,
    detail: described.detail,
    clientName: input.clientId
      ? input.clientNames.get(input.clientId) ?? null
      : null,
  };
}

async function loadActorLabels(
  practiceId: string,
  sessionUserId: string,
  sessionEmail: string | null,
): Promise<Map<string, string>> {
  const labels = new Map<string, string>();
  if (sessionEmail) labels.set(sessionUserId, sessionEmail);

  if (isDemoMode()) {
    const { demoStore } = await import("@/server/demo/store");
    for (const member of demoStore.teamMembers) {
      if (member.practiceId !== practiceId) continue;
      labels.set(member.id, member.name || member.email);
    }
    return labels;
  }

  if (isSupabaseConfigured()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data } = await supabase
      .from("practice_members")
      .select("user_id, email, display_name")
      .eq("practice_id", practiceId);
    for (const member of data ?? []) {
      const userId = typeof member.user_id === "string" ? member.user_id : null;
      const label =
        (typeof member.display_name === "string" && member.display_name.trim()) ||
        (typeof member.email === "string" && member.email.trim()) ||
        null;
      if (userId && label) labels.set(userId, label);
    }
  }

  return labels;
}

async function fillMissingActorEmails(
  actorIds: string[],
  labels: Map<string, string>,
) {
  const missing = [...new Set(actorIds)].filter(
    (id) =>
      id &&
      !labels.has(id) &&
      id !== "client-portal" &&
      !id.startsWith("system:") &&
      /^[0-9a-f-]{36}$/i.test(id),
  );
  if (!missing.length || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { getSupabaseAdmin } = await import("@/lib/supabase");
    const admin = getSupabaseAdmin();
    await Promise.all(
      missing.slice(0, 40).map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        const email = data.user?.email?.trim();
        if (email) labels.set(id, email);
      }),
    );
  } catch {
    // Keep the log readable even if a former member can no longer be named.
  }
}

/** Unified admin activity feed — audit trail + support tickets. */
export async function listPracticeLogs(
  page = 1,
  pageSize = PRACTICE_LOG_PAGE_SIZE,
): Promise<{ rows: PracticeLogRow[]; page: number; pageCount: number }> {
  const session = await requireSession();
  assertCanViewLogs(session);
  const safePage = Math.max(1, Math.floor(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Math.floor(pageSize) || PRACTICE_LOG_PAGE_SIZE));
  const limit = 500;

  function pageOf(all: PracticeLogRow[]) {
    all.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const pageCount = Math.max(1, Math.ceil(all.length / safeSize));
    const current = Math.min(safePage, pageCount);
    const start = (current - 1) * safeSize;
    return {
      rows: all.slice(start, start + safeSize),
      page: current,
      pageCount,
    };
  }

  const rows: PracticeLogRow[] = [];
  const clientNames = new Map<string, string>();
  const actorLabels = await loadActorLabels(
    session.practiceId,
    session.userId,
    session.email,
  );

  if (isDemoMode()) {
    const { demoStore } = await import("@/server/demo/store");
    for (const c of demoStore.clients) {
      if (c.practiceId === session.practiceId) clientNames.set(c.id, c.name);
    }
    for (const e of [...demoStore.auditEvents].reverse()) {
      if (e.practiceId !== session.practiceId) continue;
      const clientId = typeof e.clientId === "string" ? e.clientId : null;
      rows.push(
        logRow({
          id: `audit-${String(e.id)}`,
          at: String(e.createdAt ?? new Date().toISOString()),
          action: String(e.action ?? "event"),
          entityType: String(e.entityType ?? "activity"),
          actorId: typeof e.actorId === "string" ? e.actorId : null,
          detail: e.detail,
          clientId,
          clientNames,
          actorLabels,
        }),
      );
      if (rows.length >= limit) break;
    }
    return pageOf(rows);
  }

  if (isSupabaseConfigured()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data: clientRows } = await supabase
      .from("clients")
      .select("id, name")
      .eq("practice_id", session.practiceId);
    for (const c of clientRows ?? []) {
      clientNames.set(c.id as string, c.name as string);
    }
    const { data: events } = await supabase
      .from("audit_events")
      .select(
        "id, created_at, actor_id, action, entity_type, client_id, detail",
      )
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: false })
      .limit(limit);
    await fillMissingActorEmails(
      (events ?? []).map((e) => String(e.actor_id ?? "")),
      actorLabels,
    );
    for (const e of events ?? []) {
      rows.push(
        logRow({
          id: `audit-${e.id}`,
          at: String(e.created_at),
          action: String(e.action),
          entityType: String(e.entity_type ?? "activity"),
          actorId: (e.actor_id as string) ?? null,
          detail: e.detail,
          clientId: (e.client_id as string | null) ?? null,
          clientNames,
          actorLabels,
        }),
      );
    }
    const { data: tickets } = await supabase
      .from("support_tickets")
      .select("id, ticket_ref, subject, status, created_at")
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: false })
      .limit(limit);
    for (const t of tickets ?? []) {
      rows.push({
        id: `ticket-${t.id}`,
        at: String(t.created_at),
        source: practiceLogTypeLabel("ticket"),
        actor: null,
        summary: `Ticket ${t.ticket_ref}: ${t.subject}`,
        detail: String(t.status),
      });
    }
    return pageOf(rows);
  }

  const db = getDb();
  if (!db) return { rows: [], page: 1, pageCount: 1 };

  const named = await db
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(eq(clients.practiceId, session.practiceId));
  for (const c of named) clientNames.set(c.id, c.name);

  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.practiceId, session.practiceId))
    .orderBy(desc(auditEvents.createdAt))
    .limit(limit);

  for (const e of events) {
    rows.push(
      logRow({
        id: `audit-${e.id}`,
        at: e.createdAt.toISOString(),
        action: e.action,
        entityType: e.entityType,
        actorId: e.actorId,
        detail: e.detail,
        clientId: e.clientId,
        clientNames,
        actorLabels,
      }),
    );
  }

  try {
    const tickets = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.practiceId, session.practiceId))
      .orderBy(desc(supportTickets.createdAt))
      .limit(limit);
    for (const t of tickets) {
      rows.push({
        id: `ticket-${t.id}`,
        at: t.createdAt.toISOString(),
        source: practiceLogTypeLabel("ticket"),
        actor: null,
        summary: `Ticket ${t.ticketRef}: ${t.subject}`,
        detail: t.status,
      });
    }
  } catch {
    // Table may not exist until migration is applied.
  }

  return pageOf(rows);
}

export async function listSupportTickets() {
  const session = await requireSession();

  if (isSupabaseConfigured()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data } = await supabase
      .from("support_tickets")
      .select("*")
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: false })
      .limit(100);
    return (data ?? []).map((t) => ({
      id: t.id as string,
      ticketRef: t.ticket_ref as string,
      subject: t.subject as string,
      message: t.message as string,
      helpTopic: (t.help_topic as string) ?? null,
      module: (t.module as string) ?? null,
      status: t.status as string,
      createdAt: new Date(t.created_at as string),
    }));
  }

  const db = getDb();
  if (!db) return [];
  try {
    return db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.practiceId, session.practiceId))
      .orderBy(desc(supportTickets.createdAt))
      .limit(100);
  } catch {
    return [];
  }
}
