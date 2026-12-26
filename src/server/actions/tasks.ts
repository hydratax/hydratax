"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { isMemoryStore, isSupabaseConfigured } from "@/lib/env";
import {
  decodeTaskBodyMeta,
  encodeTaskBodyWithMeta,
  type PracticeTask,
  type PracticeTaskComment,
  type PracticeTaskKind,
} from "@/lib/practice-tasks";
import { ensurePracticeTaskInbox } from "@/server/tasks/inbox";
import { storeClientDocumentBytes } from "@/server/documents/store-bytes";

function mapTaskRow(row: Record<string, unknown>): PracticeTask {
  const singleId = (row.assignee_user_id as string | null) ?? null;
  const rawIds = Array.isArray(row.assignee_user_ids)
    ? (row.assignee_user_ids as string[]).filter(Boolean)
    : [];
  const assigneeUserIds = rawIds.length
    ? [...new Set(rawIds)]
    : singleId
      ? [singleId]
      : [];
  const assigneeNames = Array.isArray(row.assignee_names)
    ? (row.assignee_names as string[])
    : row.assignee_name
      ? [String(row.assignee_name)]
      : [];
  const meta = decodeTaskBodyMeta((row.body as string | null) ?? null);
  return {
    id: String(row.id),
    practiceId: String(row.practice_id),
    kind: row.kind as PracticeTask["kind"],
    status: row.status as PracticeTask["status"],
    title: String(row.title),
    body: meta.body,
    urgency: meta.urgency,
    dueDate: meta.dueDate,
    fromAddress: (row.from_address as string | null) ?? null,
    source: (row.source as PracticeTask["source"]) ?? "email",
    sourceEmailId: (row.source_email_id as string | null) ?? null,
    clientId: (row.client_id as string | null) ?? null,
    clientName: (row.client_name as string | null) ?? null,
    assigneeUserId: singleId ?? assigneeUserIds[0] ?? null,
    assigneeName:
      (row.assignee_name as string | null) ??
      (assigneeNames.length ? assigneeNames.join(", ") : null),
    assigneeUserIds,
    assigneeNames,
    unreadCount: Number(row.unread_count ?? 0),
    allocatedBy: (row.allocated_by as string | null) ?? null,
    allocatedAt: (row.allocated_at as string | null) ?? null,
    filename: (row.filename as string | null) ?? null,
    contentType: (row.content_type as string | null) ?? null,
    storageKey: (row.storage_key as string | null) ?? null,
    byteSize: (row.byte_size as number | null) ?? null,
    createdBy: (row.created_by as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    commentCount: Number(row.comment_count ?? 0),
  };
}

export async function getPracticeTaskInbox(): Promise<{
  inboxEmail: string;
  inboxKey: string;
}> {
  const session = await requireSession();
  const inbox = await ensurePracticeTaskInbox({
    practiceId: session.practiceId,
    practiceName: session.practiceName,
  });
  return { inboxEmail: inbox.inboxEmail, inboxKey: inbox.inboxKey };
}

export async function listPracticeTasks(
  kind?: PracticeTaskKind,
): Promise<PracticeTask[]> {
  const session = await requireSession();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const clients = new Map(
      memoryStore.clients
        .filter((c) => c.practiceId === session.practiceId)
        .map((c) => [c.id, c.name]),
    );
    const members = new Map(
      memoryStore.teamMembers
        .filter((m) => m.practiceId === session.practiceId)
        .map((m) => [m.id, m.name]),
    );
    // Also allow assignee by user id string for memory
    return memoryStore.practiceTasks
      .filter(
        (t) =>
          t.practiceId === session.practiceId &&
          (!kind || t.kind === kind),
      )
      .map((t) => ({
        ...t,
        clientName: t.clientId ? clients.get(t.clientId) ?? null : null,
        assigneeName: t.assigneeUserId
          ? members.get(t.assigneeUserId) ?? t.assigneeUserId
          : null,
        commentCount: memoryStore.practiceTaskComments.filter(
          (c) => c.taskId === t.id,
        ).length,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  if (!isSupabaseConfigured()) return [];

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  let q = supabase
    .from("practice_tasks")
    .select(
      "*, clients(name), practice_task_comments(count)",
    )
    .eq("practice_id", session.practiceId)
    .order("created_at", { ascending: false });
  if (kind) q = q.eq("kind", kind);

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const assigneeIds = [
    ...new Set(
      (data ?? []).flatMap((r) => {
        const arr = Array.isArray(r.assignee_user_ids)
          ? (r.assignee_user_ids as string[])
          : [];
        const single = r.assignee_user_id as string | null;
        return [...arr, ...(single ? [single] : [])].filter(Boolean);
      }),
    ),
  ];
  const nameByUser = new Map<string, string>();
  if (assigneeIds.length) {
    const { data: members } = await supabase
      .from("practice_members")
      .select("user_id, display_name, email")
      .eq("practice_id", session.practiceId)
      .in("user_id", assigneeIds);
    for (const m of members ?? []) {
      nameByUser.set(
        m.user_id as string,
        (m.display_name as string) ||
          (m.email as string) ||
          "Team member",
      );
    }
  }

  // Count unread notifications per task for the current user (best-effort).
  const unreadByTask = new Map<string, number>();
  try {
    const { data: notifs } = await supabase
      .from("practice_task_notifications")
      .select("task_id")
      .eq("practice_id", session.practiceId)
      .eq("recipient_user_id", session.userId)
      .is("read_at", null);
    for (const n of notifs ?? []) {
      const tid = String(n.task_id);
      unreadByTask.set(tid, (unreadByTask.get(tid) ?? 0) + 1);
    }
  } catch {
    /* migration may not be applied yet */
  }

  return (data ?? []).map((row) => {
    const clientRel = row.clients as
      | { name: string }
      | { name: string }[]
      | null;
    const clientName = Array.isArray(clientRel)
      ? clientRel[0]?.name
      : clientRel?.name;
    const comments = row.practice_task_comments as
      | { count: number }[]
      | null;
    const count = Array.isArray(comments) ? Number(comments[0]?.count ?? 0) : 0;
    const rowIds = Array.isArray(row.assignee_user_ids) &&
      (row.assignee_user_ids as string[]).length > 0
      ? (row.assignee_user_ids as string[])
      : row.assignee_user_id
        ? [row.assignee_user_id as string]
        : [];
    const assigneeNames = rowIds.map(
      (uid) => nameByUser.get(uid) ?? "Team member",
    );
    return mapTaskRow({
      ...row,
      client_name: clientName ?? null,
      assignee_user_ids: rowIds,
      assignee_names: assigneeNames,
      assignee_name: assigneeNames.length ? assigneeNames.join(", ") : null,
      unread_count: unreadByTask.get(String(row.id)) ?? 0,
      comment_count: count,
    });
  });
}

/** Team members available for query allocation (any desk user). */
export async function listTaskAssignees(): Promise<
  Array<{ userId: string; name: string; email: string }>
> {
  const session = await requireSession();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const members = memoryStore.teamMembers.filter(
      (m) => m.practiceId === session.practiceId && m.active,
    );
    const list = members.map((m) => ({
      userId: m.id,
      name: m.name,
      email: m.email,
    }));
    // Always include the current user
    if (!list.some((m) => m.userId === session.userId)) {
      list.unshift({
        userId: session.userId,
        name: session.email ?? "You",
        email: session.email ?? "",
      });
    }
    return list;
  }

  if (!isSupabaseConfigured()) return [];
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("practice_members")
    .select("user_id, display_name, email")
    .eq("practice_id", session.practiceId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((m) => ({
    userId: m.user_id as string,
    name:
      (m.display_name as string) ||
      (m.email as string) ||
      "Team member",
    email: (m.email as string) ?? "",
  }));
}

const allocateDocumentSchema = z.object({
  taskId: z.string().min(1),
  clientId: z.string().min(1),
});

export async function allocateDocumentToClient(
  input: z.infer<typeof allocateDocumentSchema>,
) {
  const session = await requireSession();
  if (session.role === "readonly") {
    throw new Error("Read-only users cannot allocate tasks.");
  }
  const data = allocateDocumentSchema.parse(input);
  const now = new Date().toISOString();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const task = memoryStore.practiceTasks.find(
      (t) =>
        t.id === data.taskId &&
        t.practiceId === session.practiceId &&
        t.kind === "document",
    );
    if (!task) throw new Error("Document task not found.");
    const client = memoryStore.clients.find(
      (c) => c.id === data.clientId && c.practiceId === session.practiceId,
    );
    if (!client) throw new Error("Client not found.");

    if (task.storageKey && task.filename) {
      let bytes: Uint8Array;
      if (task.storageKey.startsWith("data:")) {
        const b64 = task.storageKey.split(",")[1] ?? "";
        bytes = new Uint8Array(Buffer.from(b64, "base64"));
      } else {
        bytes = new TextEncoder().encode(task.body ?? task.title);
      }
      await storeClientDocumentBytes({
        practiceId: session.practiceId,
        clientId: data.clientId,
        filename: task.filename,
        contentType: task.contentType ?? "application/octet-stream",
        bytes,
        category: "tasks_inbox",
        uploadedBy: session.userId,
        folder: "tasks",
      });
    }

    task.clientId = data.clientId;
    task.status = "allocated";
    task.allocatedBy = session.userId;
    task.allocatedAt = now;
    task.updatedAt = now;
    revalidatePath("/tasks");
    return;
  }

  if (!isSupabaseConfigured()) throw new Error("Tasks require Supabase.");
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: task, error: taskErr } = await supabase
    .from("practice_tasks")
    .select("*")
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId)
    .eq("kind", "document")
    .maybeSingle();
  if (taskErr) throw new Error(taskErr.message);
  if (!task) throw new Error("Document task not found.");

  const { data: client, error: clientErr } = await supabase
    .from("clients")
    .select("id")
    .eq("id", data.clientId)
    .eq("practice_id", session.practiceId)
    .maybeSingle();
  if (clientErr) throw new Error(clientErr.message);
  if (!client) throw new Error("Client not found.");

  // Copy into the client's document store when we have a fetchable URL
  if (task.storage_key && task.filename) {
    try {
      const key = task.storage_key as string;
      let bytes: Uint8Array | null = null;
      if (key.startsWith("http://") || key.startsWith("https://")) {
        const res = await fetch(key);
        if (res.ok) bytes = new Uint8Array(await res.arrayBuffer());
      } else if (key.startsWith("r2://") || !key.includes("://")) {
        try {
          const { getR2Object } = await import("@/server/storage/r2");
          const objectKey = key.startsWith("r2://")
            ? key.replace(/^r2:\/\/[^/]+\//, "")
            : key;
          const obj = await getR2Object(objectKey);
          if (obj.body) bytes = new Uint8Array(obj.body);
        } catch {
          /* leave task linked without re-copy if download fails */
        }
      }
      if (bytes) {
        await storeClientDocumentBytes({
          practiceId: session.practiceId,
          clientId: data.clientId,
          filename: task.filename as string,
          contentType:
            (task.content_type as string) || "application/octet-stream",
          bytes,
          category: "tasks_inbox",
          uploadedBy: session.userId,
          folder: "tasks",
        });
      }
    } catch {
      /* allocation still proceeds with client link */
    }
  }

  const { error: updErr } = await supabase
    .from("practice_tasks")
    .update({
      client_id: data.clientId,
      status: "allocated",
      allocated_by: session.userId,
      allocated_at: now,
      updated_at: now,
    })
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId);
  if (updErr) throw new Error(updErr.message);

  revalidatePath("/tasks");
  revalidatePath(`/clients/${data.clientId}/documents`);
}

function canManageTasksSession(session: {
  role: string;
  moduleAccesses: readonly string[];
}): boolean {
  if (session.role === "readonly") return false;
  if (session.role === "owner" || session.role === "admin") return true;
  return (
    session.moduleAccesses.includes("full") ||
    session.moduleAccesses.includes("admin")
  );
}

const createTeamTaskSchema = z.object({
  title: z.string().min(1, "Enter a task title").max(200),
  body: z.string().max(8000).optional(),
  assigneeUserIds: z.array(z.string().min(1)).default([]),
  urgency: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  dueDate: z.string().max(20).optional(),
  clientId: z.string().max(100).optional(),
  attachment: z
    .object({
      filename: z.string().min(1).max(240),
      contentType: z.string().max(120).optional(),
      base64: z.string().min(1),
      byteSize: z.number().int().min(1).max(10 * 1024 * 1024),
    })
    .optional(),
});

export async function createTeamTask(
  input: z.infer<typeof createTeamTaskSchema>,
) {
  const session = await requireSession();
  if (!canManageTasksSession(session)) {
    throw new Error("Only admins can create or edit tasks.");
  }
  const data = createTeamTaskSchema.parse(input);
  const title = data.title.trim();
  const encodedBody = encodeTaskBodyWithMeta(
    data.body,
    data.urgency,
    data.dueDate,
  );
  const body = encodedBody;
  const assigneeUserIds = [...new Set(data.assigneeUserIds)];
  const clientId = data.clientId?.trim() || null;
  const now = new Date().toISOString();
  const status = assigneeUserIds.length > 0 ? "allocated" : "unallocated";

  // Prepare optional file attachment
  let filename: string | null = null;
  let contentType: string | null = null;
  let storageKey: string | null = null;
  let byteSize: number | null = null;

  if (data.attachment) {
    const safeName = data.attachment.filename
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 180);
    const bytes = Buffer.from(data.attachment.base64, "base64");
    if (bytes.length > 10 * 1024 * 1024) {
      throw new Error("Attachment must be 10 MB or smaller.");
    }
    filename = data.attachment.filename.slice(0, 240);
    contentType = data.attachment.contentType || "application/octet-stream";
    byteSize = bytes.length;
    const { isR2Configured, uploadToR2 } = await import("@/server/storage/r2");
    if (isR2Configured()) {
      const objectKey = `practices/${session.practiceId}/tasks/${crypto.randomUUID()}/${safeName}`;
      await uploadToR2({
        key: objectKey,
        body: bytes,
        contentType,
      });
      storageKey = `r2://${objectKey}`;
    } else {
      storageKey = `data:${contentType};base64,${bytes.toString("base64")}`;
    }
  }

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const task: PracticeTask = {
      id: crypto.randomUUID(),
      practiceId: session.practiceId,
      kind: "query",
      status,
      title,
      body,
      fromAddress: session.email ?? "Team",
      source: "manual",
      sourceEmailId: null,
      clientId,
      assigneeUserId: assigneeUserIds[0] ?? null,
      assigneeUserIds,
      allocatedBy: assigneeUserIds.length ? session.userId : null,
      allocatedAt: assigneeUserIds.length ? now : null,
      filename,
      contentType,
      storageKey,
      byteSize,
      createdBy: session.userId,
      createdAt: now,
      updatedAt: now,
    };
    memoryStore.practiceTasks.push(task);
    revalidatePath("/tasks");
    return { id: task.id };
  }

  if (!isSupabaseConfigured()) throw new Error("Tasks require Supabase.");
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  let verifiedClientId: string | null = null;
  if (clientId) {
    const { data: clientRow } = await supabase
      .from("clients")
      .select("id")
      .eq("id", clientId)
      .eq("practice_id", session.practiceId)
      .maybeSingle();
    if (clientRow?.id) verifiedClientId = String(clientRow.id);
  }

  const { data: inserted, error } = await supabase
    .from("practice_tasks")
    .insert({
      practice_id: session.practiceId,
      kind: "query",
      status,
      title,
      body,
      from_address: session.email ?? null,
      source: "manual",
      client_id: verifiedClientId,
      filename,
      content_type: contentType,
      storage_key: storageKey,
      byte_size: byteSize,
      assignee_user_id: assigneeUserIds[0] ?? null,
      assignee_user_ids: assigneeUserIds,
      allocated_by: assigneeUserIds.length ? session.userId : null,
      allocated_at: assigneeUserIds.length ? now : null,
      created_by: session.userId,
      created_at: now,
      updated_at: now,
    })
    .select("id")
    .single();
  if (error || !inserted) throw new Error(error?.message ?? "Could not create task.");

  const recipients = assigneeUserIds.filter((uid) => uid !== session.userId);
  if (recipients.length) {
    try {
      await supabase.from("practice_task_notifications").insert(
        recipients.map((uid) => ({
          practice_id: session.practiceId,
          task_id: inserted.id,
          recipient_user_id: uid,
          actor_user_id: session.userId,
          kind: "assigned",
        })),
      );
    } catch {
      /* best-effort */
    }
  }

  revalidatePath("/tasks");
  revalidatePath("/dashboard");
  return { id: String(inserted.id) };
}

const allocateMultiSchema = z.object({
  taskId: z.string().min(1),
  assigneeUserIds: z.array(z.string().min(1)).min(1, "Select at least one team member."),
});

export async function allocateTaskToMembers(
  input: z.infer<typeof allocateMultiSchema>,
) {
  const session = await requireSession();
  if (!canManageTasksSession(session)) {
    throw new Error("Only admins can assign tasks.");
  }
  const data = allocateMultiSchema.parse(input);
  const assigneeUserIds = [...new Set(data.assigneeUserIds)];
  const now = new Date().toISOString();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const task = memoryStore.practiceTasks.find(
      (t) =>
        t.id === data.taskId &&
        t.practiceId === session.practiceId &&
        t.kind === "query",
    );
    if (!task) throw new Error("Task not found.");
    task.assigneeUserId = assigneeUserIds[0] ?? null;
    task.assigneeUserIds = assigneeUserIds;
    task.status = "allocated";
    task.allocatedBy = session.userId;
    task.allocatedAt = now;
    task.updatedAt = now;
    revalidatePath("/tasks");
    return;
  }

  if (!isSupabaseConfigured()) throw new Error("Tasks require Supabase.");
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: existingTask } = await supabase
    .from("practice_tasks")
    .select("assignee_user_id, assignee_user_ids")
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId)
    .maybeSingle();
  const prevIds = new Set<string>([
    ...((existingTask?.assignee_user_ids as string[] | null) ?? []),
    ...(existingTask?.assignee_user_id ? [String(existingTask.assignee_user_id)] : []),
  ]);

  const { data: validMembers } = await supabase
    .from("practice_members")
    .select("user_id")
    .eq("practice_id", session.practiceId)
    .in("user_id", assigneeUserIds);
  const validSet = new Set((validMembers ?? []).map((m) => String(m.user_id)));
  const cleanIds = assigneeUserIds.filter((uid) => validSet.has(uid));
  if (!cleanIds.length) {
    throw new Error("None of the selected people are on your practice team.");
  }

  const { error } = await supabase
    .from("practice_tasks")
    .update({
      assignee_user_id: cleanIds[0],
      assignee_user_ids: cleanIds,
      status: "allocated",
      allocated_by: session.userId,
      allocated_at: now,
      updated_at: now,
    })
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId)
    .eq("kind", "query");
  if (error) throw new Error(error.message);

  // Notify newly assigned members (excluding whoever allocated it).
  const newlyAssigned = cleanIds.filter(
    (uid) => uid !== session.userId && !prevIds.has(uid),
  );
  if (newlyAssigned.length) {
    try {
      await supabase.from("practice_task_notifications").insert(
        newlyAssigned.map((uid) => ({
          practice_id: session.practiceId,
          task_id: data.taskId,
          recipient_user_id: uid,
          actor_user_id: session.userId,
          kind: "assigned",
        })),
      );
    } catch {
      /* best-effort */
    }
  }

  revalidatePath("/tasks");
  revalidatePath("/dashboard");
}

const allocateQuerySchema = z.object({
  taskId: z.string().min(1),
  assigneeUserId: z.string().min(1),
});

export async function allocateQueryToMember(
  input: z.infer<typeof allocateQuerySchema>,
) {
  const data = allocateQuerySchema.parse(input);
  return allocateTaskToMembers({
    taskId: data.taskId,
    assigneeUserIds: [data.assigneeUserId],
  });
}

const commentSchema = z.object({
  taskId: z.string().min(1),
  body: z.string().min(1).max(8000),
});

export async function addTaskComment(input: z.infer<typeof commentSchema>) {
  const session = await requireSession();
  if (session.role === "readonly") {
    throw new Error("Read-only users cannot comment.");
  }
  const data = commentSchema.parse(input);
  const body = data.body.trim();
  const now = new Date().toISOString();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const task = memoryStore.practiceTasks.find(
      (t) => t.id === data.taskId && t.practiceId === session.practiceId,
    );
    if (!task) throw new Error("Task not found.");
    if (task.kind !== "query") {
      throw new Error("Comments are only on queries.");
    }
    memoryStore.practiceTaskComments.push({
      id: crypto.randomUUID(),
      practiceId: session.practiceId,
      taskId: data.taskId,
      authorUserId: session.userId,
      authorName: session.email ?? "You",
      body,
      createdAt: now,
    });
    revalidatePath("/tasks");
    return;
  }

  if (!isSupabaseConfigured()) throw new Error("Tasks require Supabase.");
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: task } = await supabase
    .from("practice_tasks")
    .select("id, kind, assignee_user_id, assignee_user_ids, allocated_by, created_by")
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId)
    .maybeSingle();
  if (!task) throw new Error("Task not found.");
  if (task.kind !== "query") throw new Error("Comments are only on queries.");

  const { error } = await supabase.from("practice_task_comments").insert({
    practice_id: session.practiceId,
    task_id: data.taskId,
    author_user_id: session.userId,
    body,
    created_at: now,
  });
  if (error) throw new Error(error.message);

  // Notify every assigned member + creator/allocator (excluding the commenter).
  const notifyIds = [
    ...new Set([
      ...((task.assignee_user_ids as string[] | null) ?? []),
      ...(task.assignee_user_id ? [String(task.assignee_user_id)] : []),
      ...(task.allocated_by ? [String(task.allocated_by)] : []),
      ...(task.created_by ? [String(task.created_by)] : []),
    ]),
  ].filter((uid) => uid !== session.userId);

  if (notifyIds.length) {
    try {
      await supabase.from("practice_task_notifications").insert(
        notifyIds.map((uid) => ({
          practice_id: session.practiceId,
          task_id: data.taskId,
          recipient_user_id: uid,
          actor_user_id: session.userId,
          kind: "comment",
        })),
      );
    } catch {
      /* best-effort */
    }
  }

  revalidatePath("/tasks");
  revalidatePath("/dashboard");
}

export async function listTaskComments(
  taskId: string,
): Promise<PracticeTaskComment[]> {
  const session = await requireSession();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    return memoryStore.practiceTaskComments
      .filter(
        (c) => c.taskId === taskId && c.practiceId === session.practiceId,
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  if (!isSupabaseConfigured()) return [];
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: task } = await supabase
    .from("practice_tasks")
    .select("id")
    .eq("id", taskId)
    .eq("practice_id", session.practiceId)
    .maybeSingle();
  if (!task) return [];

  const { data, error } = await supabase
    .from("practice_task_comments")
    .select("id, practice_id, task_id, author_user_id, body, created_at")
    .eq("task_id", taskId)
    .eq("practice_id", session.practiceId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const authorIds = [
    ...new Set((data ?? []).map((c) => c.author_user_id as string)),
  ];
  const nameByUser = new Map<string, string>();
  if (authorIds.length) {
    const { data: members } = await supabase
      .from("practice_members")
      .select("user_id, display_name, email")
      .eq("practice_id", session.practiceId)
      .in("user_id", authorIds);
    for (const m of members ?? []) {
      nameByUser.set(
        m.user_id as string,
        (m.display_name as string) ||
          (m.email as string) ||
          "Team member",
      );
    }
  }

  return (data ?? []).map((c) => ({
    id: c.id as string,
    practiceId: c.practice_id as string,
    taskId: c.task_id as string,
    authorUserId: c.author_user_id as string,
    authorName: nameByUser.get(c.author_user_id as string) ?? "Team member",
    body: c.body as string,
    createdAt: c.created_at as string,
  }));
}

const markDoneSchema = z.object({
  taskId: z.string().min(1),
});

export async function markTaskDone(input: z.infer<typeof markDoneSchema>) {
  const session = await requireSession();
  if (session.role === "readonly") {
    throw new Error("Read-only users cannot update tasks.");
  }
  const data = markDoneSchema.parse(input);
  const now = new Date().toISOString();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const task = memoryStore.practiceTasks.find(
      (t) => t.id === data.taskId && t.practiceId === session.practiceId,
    );
    if (!task) throw new Error("Task not found.");
    task.status = "done";
    task.updatedAt = now;
    revalidatePath("/tasks");
    return;
  }

  if (!isSupabaseConfigured()) throw new Error("Tasks require Supabase.");
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { error } = await supabase
    .from("practice_tasks")
    .update({ status: "done", updated_at: now })
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId);
  if (error) throw new Error(error.message);
  revalidatePath("/tasks");
}

const updateTaskMetaSchema = z.object({
  taskId: z.string().min(1),
  urgency: z.enum(["low", "normal", "high", "urgent"]),
  dueDate: z.string().max(20).optional(),
});

export async function updateTaskMeta(
  input: z.infer<typeof updateTaskMetaSchema>,
) {
  const session = await requireSession();
  if (!canManageTasksSession(session)) {
    throw new Error("Only admins can change urgency or deadline.");
  }
  const data = updateTaskMetaSchema.parse(input);
  const now = new Date().toISOString();

  if (isMemoryStore()) {
    const { memoryStore } = await import("@/server/demo/store");
    const task = memoryStore.practiceTasks.find(
      (t) => t.id === data.taskId && t.practiceId === session.practiceId,
    );
    if (!task) throw new Error("Task not found.");
    task.urgency = data.urgency;
    task.dueDate = data.dueDate?.trim() || null;
    task.updatedAt = now;
    revalidatePath("/tasks");
    return;
  }

  if (!isSupabaseConfigured()) throw new Error("Tasks require Supabase.");
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("practice_tasks")
    .select("body")
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId)
    .maybeSingle();
  if (!existing) throw new Error("Task not found.");

  const { body: cleanBody } = decodeTaskBodyMeta(
    (existing.body as string | null) ?? null,
  );
  const nextBody = encodeTaskBodyWithMeta(
    cleanBody,
    data.urgency,
    data.dueDate,
  );

  const { error } = await supabase
    .from("practice_tasks")
    .update({ body: nextBody, updated_at: now })
    .eq("id", data.taskId)
    .eq("practice_id", session.practiceId);
  if (error) throw new Error(error.message);
  revalidatePath("/tasks");
}

export async function markTaskNotificationsRead(taskId: string) {
  const session = await requireSession();
  if (!isSupabaseConfigured() || isMemoryStore()) return;
  try {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    await supabase
      .from("practice_task_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("practice_id", session.practiceId)
      .eq("task_id", taskId)
      .eq("recipient_user_id", session.userId)
      .is("read_at", null);
    revalidatePath("/tasks");
    revalidatePath("/dashboard");
  } catch {
    /* migration may not be applied yet */
  }
}

/**
 * Unread counts for the WhatsApp-style badge on the Tasks button (task
 * assignments + task comments + unread direct team chat messages).
 */
export async function getUnreadTaskAndChatCount(): Promise<{
  tasks: number;
  chat: number;
  total: number;
}> {
  const session = await requireSession();
  if (!isSupabaseConfigured() || isMemoryStore()) {
    return { tasks: 0, chat: 0, total: 0 };
  }
  try {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const [taskRes, chatRes] = await Promise.all([
      supabase
        .from("practice_task_notifications")
        .select("id", { count: "exact", head: true })
        .eq("practice_id", session.practiceId)
        .eq("recipient_user_id", session.userId)
        .is("read_at", null),
      supabase
        .from("practice_chat_messages")
        .select("id", { count: "exact", head: true })
        .eq("practice_id", session.practiceId)
        .eq("recipient_user_id", session.userId)
        .is("read_at", null),
    ]);
    const tasks = taskRes.count ?? 0;
    const chat = chatRes.count ?? 0;
    return { tasks, chat, total: tasks + chat };
  } catch {
    return { tasks: 0, chat: 0, total: 0 };
  }
}
