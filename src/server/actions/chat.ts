"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/server/auth/session";
import { isMemoryStore, isR2Configured, isSupabaseConfigured } from "@/lib/env";
import { inspectUpload } from "@/lib/file-types";
import { clientSlugFor } from "@/lib/client-slug";
import type { PracticeChatMessage } from "@/lib/practice-tasks";

const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export type ChatThreadSummary = {
  /** `null` = practice-wide team channel; otherwise teammate's userId */
  peerUserId: string | null;
  name: string;
  email: string;
  unreadCount: number;
};

async function chatDb() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { getSupabaseAdmin } = await import("@/lib/supabase");
    return getSupabaseAdmin();
  }
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export async function listChatMembers(): Promise<
  Array<{ userId: string; name: string; email: string }>
> {
  const session = await requireSession();
  if (!isSupabaseConfigured() || isMemoryStore()) return [];
  try {
    const supabase = await chatDb();
    const { data } = await supabase
      .from("practice_members")
      .select("user_id, display_name, email")
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: true });
    return (data ?? []).map((m) => ({
      userId: String(m.user_id),
      name:
        (m.display_name as string) ||
        (m.email as string) ||
        "Team member",
      email: (m.email as string) ?? "",
    }));
  } catch {
    return [];
  }
}

export async function listChatClients(): Promise<
  Array<{
    id: string;
    href: string;
    name: string;
    subtitle: string | null;
    kind: "company" | "person";
  }>
> {
  await requireSession();
  try {
    const [{ listClients }, { loadSaDeskRows }] = await Promise.all([
      import("@/server/actions/clients"),
      import("@/server/sa/load-sa-desk-rows"),
    ]);
    const clients = await listClients();
    const peers = clients.map((c) => ({ id: c.id, name: c.name }));

    const seen = new Set<string>();
    const results: Array<{
      id: string;
      href: string;
      name: string;
      subtitle: string | null;
      kind: "company" | "person";
    }> = [];

    // Companies & partnerships
    for (const c of clients) {
      if (c.type === "sole_trader") continue;
      const slug = clientSlugFor({ id: c.id, name: c.name }, peers);
      const dedupeKey = `co:${(c.companyNumber ?? c.name).trim().toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({
        id: `client:${c.id}`,
        href: `/clients/${slug}`,
        name: c.name,
        subtitle: c.companyNumber ? `Co. ${c.companyNumber}` : null,
        kind: "company",
      });
    }

    // Self Assessment people (sole traders + company directors)
    const saDesk = await loadSaDeskRows(clients);
    for (const s of saDesk.soleTraders) {
      const dedupeKey = `sa-sole:${s.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({
        id: dedupeKey,
        href: `/clients/${encodeURIComponent(s.slug)}/self-assessment`,
        name: s.name,
        subtitle: s.utr ? `SA · UTR ${s.utr}` : "Self Assessment",
        kind: "person",
      });
    }
    for (const d of saDesk.directors) {
      const dedupeKey = `sa-dir:${d.key}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const utr = d.taxpayer?.utr;
      results.push({
        id: dedupeKey,
        href: `/self-assessment/${encodeURIComponent(d.key)}`,
        name: d.fullName,
        subtitle: utr ? `SA · UTR ${utr}` : "Self Assessment",
        kind: "person",
      });
    }

    return results.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function listChatMessages(
  peerUserId: string | null,
): Promise<PracticeChatMessage[]> {
  const session = await requireSession();
  if (!isSupabaseConfigured() || isMemoryStore()) return [];

  try {
    const supabase = await chatDb();

    let q = supabase
      .from("practice_chat_messages")
      .select(
        "id, practice_id, sender_user_id, recipient_user_id, body, filename, content_type, byte_size, read_at, created_at",
      )
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: true })
      .limit(200);

    if (peerUserId === null) {
      q = q.is("recipient_user_id", null);
    } else {
      q = q.or(
        `and(sender_user_id.eq.${session.userId},recipient_user_id.eq.${peerUserId}),and(sender_user_id.eq.${peerUserId},recipient_user_id.eq.${session.userId})`,
      );
    }

    const { data, error } = await q;
    if (error) return [];

    // Resolve sender names in one query.
    const senderIds = [
      ...new Set((data ?? []).map((r) => String(r.sender_user_id))),
    ];
    const nameByUser = new Map<string, string>();
    if (senderIds.length) {
      const { data: members } = await supabase
        .from("practice_members")
        .select("user_id, display_name, email")
        .eq("practice_id", session.practiceId)
        .in("user_id", senderIds);
      for (const m of members ?? []) {
        nameByUser.set(
          String(m.user_id),
          (m.display_name as string) || (m.email as string) || "Team member",
        );
      }
    }

    return (data ?? []).map((r) => ({
      id: String(r.id),
      practiceId: String(r.practice_id),
      senderUserId: String(r.sender_user_id),
      senderName: nameByUser.get(String(r.sender_user_id)) ?? "Team member",
      recipientUserId: (r.recipient_user_id as string | null) ?? null,
      body: String(r.body ?? ""),
      filename: (r.filename as string | null) ?? null,
      contentType: (r.content_type as string | null) ?? null,
      byteSize: (r.byte_size as number | null) ?? null,
      readAt: (r.read_at as string | null) ?? null,
      createdAt: String(r.created_at),
    }));
  } catch {
    return [];
  }
}

export async function listChatUnreadBySender(): Promise<Record<string, number>> {
  const session = await requireSession();
  if (!isSupabaseConfigured() || isMemoryStore()) return {};

  try {
    const supabase = await chatDb();
    const { data } = await supabase
      .from("practice_chat_messages")
      .select("sender_user_id")
      .eq("practice_id", session.practiceId)
      .eq("recipient_user_id", session.userId)
      .is("read_at", null);

    const counts: Record<string, number> = {};
    for (const r of data ?? []) {
      const sid = String(r.sender_user_id);
      counts[sid] = (counts[sid] ?? 0) + 1;
    }
    return counts;
  } catch {
    return {};
  }
}

export async function markChatThreadRead(peerUserId: string) {
  const session = await requireSession();
  if (!isSupabaseConfigured() || isMemoryStore()) return;

  try {
    const supabase = await chatDb();
    await supabase
      .from("practice_chat_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("practice_id", session.practiceId)
      .eq("sender_user_id", peerUserId)
      .eq("recipient_user_id", session.userId)
      .is("read_at", null);
    revalidatePath("/tasks");
    revalidatePath("/dashboard");
  } catch {
    /* ignore */
  }
}

/**
 * Send an internal team message (1-to-1 DM or team channel) with an optional
 * file attachment. Uses FormData so files upload directly via Server Action.
 */
export async function sendChatMessage(formData: FormData): Promise<{
  ok: true;
  id: string;
} | {
  ok: false;
  error: string;
}> {
  const session = await requireSession();
  if (session.role === "readonly") {
    return { ok: false, error: "Read-only users cannot send messages." };
  }
  if (!isSupabaseConfigured() || isMemoryStore()) {
    return { ok: false, error: "Team chat requires Supabase." };
  }

  const rawPeer = String(formData.get("peerUserId") ?? "").trim();
  const recipientUserId = rawPeer && rawPeer !== "__team__" ? rawPeer : null;
  const body = String(formData.get("body") ?? "").trim();
  const file = formData.get("file");
  const hasFile = file instanceof File && file.size > 0;

  if (!body && !hasFile) {
    return { ok: false, error: "Type a message or attach a file." };
  }
  if (body.length > 8000) {
    return { ok: false, error: "Message is too long." };
  }

  let filename: string | null = null;
  let contentType: string | null = null;
  let storageKey: string | null = null;
  let byteSize: number | null = null;

  if (hasFile) {
    if (file.size > MAX_CHAT_FILE_BYTES) {
      return { ok: false, error: "Files must be 10 MB or smaller." };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const inspected = inspectUpload({
      filename: file.name,
      declaredType: file.type || "application/octet-stream",
      bytes,
    });
    if (!inspected.allowed && inspected.reason === "magic_mismatch") {
      return {
        ok: false,
        error: "File content does not match its declared type.",
      };
    }
    filename = inspected.filename;
    contentType = inspected.contentType;
    byteSize = bytes.byteLength;

    const objectKey = `practices/${session.practiceId}/chat/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${filename}`;
    if (isR2Configured()) {
      const { uploadToR2 } = await import("@/server/storage/r2");
      await uploadToR2({
        key: objectKey,
        body: bytes,
        contentType,
      });
      storageKey = `r2://${objectKey}`;
    } else {
      // Fallback: base64 data URI when R2 is not configured (e.g. local dev).
      const b64 = Buffer.from(bytes).toString("base64");
      storageKey = `data:${contentType};base64,${b64}`;
    }
  }

  const supabase = await chatDb();

  if (recipientUserId) {
    const { data: peer } = await supabase
      .from("practice_members")
      .select("user_id")
      .eq("practice_id", session.practiceId)
      .eq("user_id", recipientUserId)
      .maybeSingle();
    if (!peer) {
      return { ok: false, error: "That person is not on your practice team." };
    }
  }

  const { data: inserted, error } = await supabase
    .from("practice_chat_messages")
    .insert({
      practice_id: session.practiceId,
      sender_user_id: session.userId,
      recipient_user_id: recipientUserId,
      body,
      filename,
      content_type: contentType,
      storage_key: storageKey,
      byte_size: byteSize,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    console.error("[chat.send]", error?.message);
    return {
      ok: false,
      error: "Could not send message.",
    };
  }

  revalidatePath("/tasks");
  revalidatePath("/dashboard");
  return { ok: true, id: String(inserted.id) };
}
