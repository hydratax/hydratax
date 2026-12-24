import { safeErr } from "@/lib/redact";
import { createHash } from "crypto";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { demoStore } from "@/server/demo/store";

export type AuditInput = {
  practiceId?: string | null;
  clientId?: string | null;
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  payloadHash?: string | null;
  hmrcStatusCode?: number | null;
  hmrcCorrelationId?: string | null;
  detail?: unknown;
};

let lastHash = "GENESIS";

function computeEventHash(input: AuditInput, prevHash: string, createdAt: string) {
  const material = JSON.stringify({
    practiceId: input.practiceId ?? null,
    clientId: input.clientId ?? null,
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    payloadHash: input.payloadHash ?? null,
    hmrcStatusCode: input.hmrcStatusCode ?? null,
    hmrcCorrelationId: input.hmrcCorrelationId ?? null,
    detail: input.detail ?? null,
    prevHash,
    createdAt,
  });
  return createHash("sha256").update(material).digest("hex");
}

/**
 * Append-only audit logger. No update/delete APIs are exposed.
 */
export async function appendAuditEvent(input: AuditInput): Promise<{ id: string; eventHash: string }> {
  const createdAt = new Date().toISOString();
  const prevHash = lastHash;
  const eventHash = computeEventHash(input, prevHash, createdAt);
  const id = crypto.randomUUID();

  if (isDemoMode()) {
    demoStore.auditEvents.push({
      id,
      practiceId: input.practiceId ?? null,
      clientId: input.clientId ?? null,
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      payloadHash: input.payloadHash ?? null,
      hmrcStatusCode: input.hmrcStatusCode ?? null,
      hmrcCorrelationId: input.hmrcCorrelationId ?? null,
      detail: input.detail ?? null,
      prevHash,
      eventHash,
      createdAt,
    });
    lastHash = eventHash;
    return { id, eventHash };
  }

  // Prefer Supabase when configured (production Netlify has no DATABASE_URL).
  if (isSupabaseConfigured()) {
    try {
      // audit_events is append-only and has NO client write policy: only the
      // server (service role) may insert, so users cannot forge/alter the trail.
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        console.warn("[audit] SUPABASE_SERVICE_ROLE_KEY not set — audit insert skipped");
        return { id, eventHash };
      }
      const { getSupabaseAdmin } = await import("@/lib/supabase");
      const supabase = getSupabaseAdmin();
      const { error } = await supabase.from("audit_events").insert({
        id,
        practice_id: input.practiceId ?? null,
        client_id: input.clientId ?? null,
        actor_id: input.actorId,
        action: input.action,
        entity_type: input.entityType,
        entity_id: input.entityId ?? null,
        payload_hash: input.payloadHash ?? null,
        hmrc_status_code: input.hmrcStatusCode ?? null,
        hmrc_correlation_id: input.hmrcCorrelationId ?? null,
        detail: input.detail ?? null,
        prev_hash: prevHash,
        event_hash: eventHash,
        created_at: createdAt,
      });
      if (error) {
        console.warn("[audit] supabase insert failed", error.message);
      } else {
        lastHash = eventHash;
      }
      return { id, eventHash };
    } catch (err) {
      console.warn("[audit] supabase insert error", safeErr(err));
      return { id, eventHash };
    }
  }

  const { getDb, hasDatabase } = await import("@/server/db");
  if (!hasDatabase()) {
    console.warn("[audit] skipped — no database configured");
    return { id, eventHash };
  }

  const { auditEvents } = await import("@/server/db/schema");
  const db = getDb();
  await db.insert(auditEvents).values({
    id,
    practiceId: input.practiceId ?? null,
    clientId: input.clientId ?? null,
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    payloadHash: input.payloadHash ?? null,
    hmrcStatusCode: input.hmrcStatusCode ?? null,
    hmrcCorrelationId: input.hmrcCorrelationId ?? null,
    detail: input.detail ?? null,
    prevHash,
    eventHash,
  });
  lastHash = eventHash;
  return { id, eventHash };
}

export async function listAuditEvents(opts: {
  clientId?: string;
  practiceId?: string;
  limit?: number;
}) {
  if (isDemoMode()) {
    return demoStore.auditEvents
      .filter((e) => {
        if (opts.clientId && e.clientId !== opts.clientId) return false;
        if (opts.practiceId && e.practiceId !== opts.practiceId) return false;
        return true;
      })
      .slice()
      .reverse()
      .slice(0, opts.limit ?? 50);
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = process.env.SUPABASE_SERVICE_ROLE_KEY
        ? (await import("@/lib/supabase")).getSupabaseAdmin()
        : await (await import("@/lib/supabase/server")).createClient();
      let query = supabase
        .from("audit_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(opts.limit ?? 50);
      if (opts.clientId) query = query.eq("client_id", opts.clientId);
      if (opts.practiceId) query = query.eq("practice_id", opts.practiceId);
      const { data, error } = await query;
      if (!error && data) {
        return data.map((row) => ({
          id: row.id as string,
          practiceId: (row.practice_id as string | null) ?? null,
          clientId: (row.client_id as string | null) ?? null,
          actorId: row.actor_id as string,
          action: row.action as string,
          entityType: row.entity_type as string,
          entityId: (row.entity_id as string | null) ?? null,
          payloadHash: (row.payload_hash as string | null) ?? null,
          hmrcStatusCode: (row.hmrc_status_code as number | null) ?? null,
          hmrcCorrelationId: (row.hmrc_correlation_id as string | null) ?? null,
          detail: row.detail ?? null,
          prevHash: (row.prev_hash as string | null) ?? null,
          eventHash: row.event_hash as string,
          createdAt: row.created_at as string,
        }));
      }
      if (error) {
        console.warn("[audit] supabase list failed", error.message);
      }
    } catch (err) {
      console.warn("[audit] supabase list error", safeErr(err));
    }
  }

  const { getDb, hasDatabase } = await import("@/server/db");
  if (!hasDatabase()) return [];

  const { auditEvents } = await import("@/server/db/schema");
  const { desc, eq, and } = await import("drizzle-orm");
  const db = getDb();
  const conditions = [];
  if (opts.clientId) conditions.push(eq(auditEvents.clientId, opts.clientId));
  if (opts.practiceId) conditions.push(eq(auditEvents.practiceId, opts.practiceId));

  return db
    .select()
    .from(auditEvents)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(auditEvents.createdAt))
    .limit(opts.limit ?? 50);
}
