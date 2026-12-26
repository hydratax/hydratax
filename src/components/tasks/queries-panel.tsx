"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addTaskComment,
  allocateTaskToMembers,
  createTeamTask,
  markTaskDone,
  markTaskNotificationsRead,
  updateTaskMeta,
} from "@/server/actions/tasks";
import {
  TASK_URGENCY_OPTIONS,
  type PracticeTask,
  type PracticeTaskComment,
  type TaskUrgency,
} from "@/lib/practice-tasks";
import { ActionToast } from "@/components/ui/action-toast";

type Assignee = { userId: string; name: string; email: string };

function urgencyOption(u: TaskUrgency | undefined) {
  return (
    TASK_URGENCY_OPTIONS.find((o) => o.value === (u ?? "normal")) ??
    TASK_URGENCY_OPTIONS[1]
  );
}

function formatDueDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function isOverdue(iso: string | null | undefined, status: string): boolean {
  if (!iso || status === "done" || status === "cancelled") return false;
  const today = new Date().toISOString().slice(0, 10);
  return iso < today;
}

export function QueriesPanel({
  tasks,
  clients = [],
  assignees,
  commentsByTask,
  canManageTasks = false,
}: {
  tasks: PracticeTask[];
  clients?: Array<{ id: string; name: string }>;
  assignees: Assignee[];
  commentsByTask: Record<string, PracticeTaskComment[]>;
  canManageTasks?: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "allocated" | "unallocated">(
    "all",
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [newUrgency, setNewUrgency] = useState<TaskUrgency>("normal");
  const [newDueDate, setNewDueDate] = useState("");
  const [newClientId, setNewClientId] = useState("");
  const [newAttachment, setNewAttachment] = useState<{
    filename: string;
    contentType: string;
    base64: string;
    byteSize: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newAssignees, setNewAssignees] = useState<string[]>([]);
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [metaEdits, setMetaEdits] = useState<
    Record<string, { urgency: TaskUrgency; dueDate: string }>
  >({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    if (filter === "all") return tasks;
    if (filter === "unallocated") {
      return tasks.filter((t) => t.status === "unallocated");
    }
    return tasks.filter((t) => t.status === "allocated" || t.status === "done");
  }, [tasks, filter]);

  function toggleInList(list: string[], uid: string): string[] {
    return list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid];
  }

  function selectedForTask(task: PracticeTask): string[] {
    if (selections[task.id]) return selections[task.id];
    if (task.assigneeUserIds?.length) return task.assigneeUserIds;
    return task.assigneeUserId ? [task.assigneeUserId] : [];
  }

  function handleOpen(task: PracticeTask) {
    const nextOpen = openId === task.id ? null : task.id;
    setOpenId(nextOpen);
    if (nextOpen && (task.unreadCount ?? 0) > 0) {
      startTransition(async () => {
        await markTaskNotificationsRead(task.id);
        router.refresh();
      });
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setNewAttachment(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setToast("Attachment must be 10 MB or smaller.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const base64 = result.includes(",") ? result.split(",")[1] ?? "" : result;
      setNewAttachment({
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        base64,
        byteSize: file.size,
      });
    };
    reader.readAsDataURL(file);
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    startTransition(async () => {
      try {
        await createTeamTask({
          title: newTitle.trim(),
          body: newBody.trim() || undefined,
          assigneeUserIds: newAssignees,
          urgency: newUrgency,
          dueDate: newDueDate || undefined,
          clientId: newClientId || undefined,
          attachment: newAttachment ?? undefined,
        });
        setNewTitle("");
        setNewBody("");
        setNewUrgency("normal");
        setNewDueDate("");
        setNewClientId("");
        setNewAttachment(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        setNewAssignees([]);
        setShowCreate(false);
        setToast(
          newAssignees.length
            ? `Task created and assigned to ${newAssignees.length} team member${newAssignees.length === 1 ? "" : "s"}.`
            : "Task created.",
        );
        router.refresh();
      } catch (err) {
        setToast(err instanceof Error ? err.message : "Could not create task.");
      }
    });
  }

  function allocate(task: PracticeTask) {
    const ids = selectedForTask(task);
    if (!ids.length) return;
    startTransition(async () => {
      try {
        await allocateTaskToMembers({ taskId: task.id, assigneeUserIds: ids });
        setToast(
          `Assigned to ${ids.length} team member${ids.length === 1 ? "" : "s"}.`,
        );
        router.refresh();
      } catch (err) {
        setToast(err instanceof Error ? err.message : "Could not allocate.");
      }
    });
  }

  function postComment(taskId: string) {
    const body = (drafts[taskId] ?? "").trim();
    if (!body) return;
    startTransition(async () => {
      try {
        await addTaskComment({ taskId, body });
        setDrafts((d) => ({ ...d, [taskId]: "" }));
        setToast("Progress comment posted.");
        router.refresh();
      } catch (err) {
        setToast(err instanceof Error ? err.message : "Could not comment.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <ActionToast message={toast} onClose={() => setToast(null)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="hydra-native-hide-intro text-sm text-ink-soft">
          Create and allocate tasks to one or more team members. Everyone
          assigned gets notified and can post progress updates.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {canManageTasks ? (
            <button
              type="button"
              className="btn btn-primary text-sm"
              onClick={() => setShowCreate((s) => !s)}
            >
              {showCreate ? "Close" : "+ New task"}
            </button>
          ) : null}
          <div className="flex gap-1 rounded-lg border border-line bg-white p-1 text-xs">
            {(
              [
                ["all", "All"],
                ["allocated", "Assigned"],
                ["unallocated", "Unallocated"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={
                  filter === key
                    ? "rounded-md bg-sea px-2.5 py-1 font-semibold text-white"
                    : "rounded-md px-2.5 py-1 text-ink-soft hover:text-ink"
                }
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {canManageTasks && showCreate ? (
        <form
          onSubmit={handleCreate}
          className="panel space-y-4 border-sea/30 p-5"
        >
          <h3 className="font-semibold text-ink">New team task</h3>
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-ink">
              Task title
              <input
                type="text"
                required
                className="input mt-1 font-normal"
                placeholder="e.g. Prepare April payroll for Acme Ltd"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </label>
            <label className="block text-sm font-semibold text-ink">
              Details
              <textarea
                className="input mt-1 min-h-[4.5rem] font-normal"
                placeholder="Instructions, deadlines, or client notes…"
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <fieldset>
                <legend className="text-sm font-semibold text-ink">
                  Urgency
                </legend>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {TASK_URGENCY_OPTIONS.map((opt) => {
                    const active = newUrgency === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setNewUrgency(opt.value)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? `${opt.badgeClass} ring-2 ring-sea/30`
                            : "border-line bg-white text-ink-soft hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <label className="block text-sm font-semibold text-ink">
                Deadline
                <input
                  type="date"
                  className="input mt-1.5 font-normal"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-ink">
                Client profile (optional)
                <select
                  className="input mt-1.5 font-normal"
                  value={newClientId}
                  onChange={(e) => setNewClientId(e.target.value)}
                >
                  <option value="">No client linked</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="block text-sm font-semibold text-ink">
                <span>Attach file (optional, max 10 MB)</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileChange}
                    className="block w-full text-xs font-normal text-ink-soft file:mr-2.5 file:rounded-lg file:border file:border-line file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:border-sea"
                  />
                  {newAttachment ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNewAttachment(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="shrink-0 rounded-lg border border-line px-2 py-1 text-xs font-semibold text-ink-soft hover:text-ink"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                {newAttachment ? (
                  <p className="mt-1 truncate text-xs font-normal text-sea">
                    Attached: {newAttachment.filename} (
                    {Math.max(1, Math.round(newAttachment.byteSize / 1024))} KB)
                  </p>
                ) : null}
              </div>
            </div>
            <fieldset>
              <legend className="text-sm font-semibold text-ink">
                Assign to team members (select one or more)
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {assignees.map((a) => {
                  const checked = newAssignees.includes(a.userId);
                  return (
                    <label
                      key={a.userId}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        checked
                          ? "border-sea bg-sea/10 text-sea"
                          : "border-line bg-white text-ink"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="accent-sea"
                        checked={checked}
                        onChange={() =>
                          setNewAssignees((prev) =>
                            toggleInList(prev, a.userId),
                          )
                        }
                      />
                      <span>{a.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="btn btn-primary text-sm"
              disabled={pending || !newTitle.trim()}
            >
              {pending ? "Saving…" : "Create & notify"}
            </button>
            <button
              type="button"
              className="btn btn-ghost text-sm"
              onClick={() => setShowCreate(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-ink-soft">
          No tasks yet. Click <strong>+ New task</strong> above or forward a
          query email to your Tasks address.
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((task) => {
            const open = openId === task.id;
            const comments = commentsByTask[task.id] ?? [];
            const assignedIds = selectedForTask(task);
            const names = task.assigneeNames?.length
              ? task.assigneeNames
              : task.assigneeName
                ? [task.assigneeName]
                : [];
            const unread = task.unreadCount ?? 0;

            return (
              <li
                key={task.id}
                className={`rounded-xl border bg-white/80 p-4 ${
                  unread > 0 ? "border-emerald-500/60" : "border-line"
                }`}
              >
                <button
                  type="button"
                  className="flex w-full flex-wrap items-start justify-between gap-3 text-left"
                  onClick={() => handleOpen(task)}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{task.title}</p>
                      {(() => {
                        const urg = urgencyOption(task.urgency);
                        return (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${urg.badgeClass}`}
                          >
                            {urg.label}
                          </span>
                        );
                      })()}
                      {task.dueDate ? (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            isOverdue(task.dueDate, task.status)
                              ? "border-red-300 bg-red-50 text-red-800"
                              : "border-line bg-sand/60 text-ink-soft"
                          }`}
                        >
                          {isOverdue(task.dueDate, task.status)
                            ? `Overdue · ${formatDueDate(task.dueDate)}`
                            : `Due ${formatDueDate(task.dueDate)}`}
                        </span>
                      ) : null}
                      {unread > 0 ? (
                        <span className="inline-flex items-center rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          {unread} new
                        </span>
                      ) : null}
                    </div>
                    {task.body ? (
                      <p className="mt-1 line-clamp-2 text-sm text-ink-soft">
                        {task.body}
                      </p>
                    ) : null}
                    {task.clientId || (task.filename && task.storageKey) ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {task.clientId ? (
                          <Link
                            href={`/clients/${task.clientId}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-full border border-sea/25 bg-sea/5 px-2.5 py-0.5 text-[11px] font-semibold text-sea hover:bg-sea/10"
                          >
                            <span>Client:</span>
                            <span>
                              {task.clientName ||
                                clients.find((c) => c.id === task.clientId)?.name ||
                                "View profile"}
                            </span>
                          </Link>
                        ) : null}
                        {task.filename && task.storageKey ? (
                          <a
                            href={`/api/tasks/file/${task.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:border-sea hover:text-sea"
                          >
                            <span>📎</span>
                            <span className="max-w-[200px] truncate">
                              {task.filename}
                            </span>
                          </a>
                        ) : null}
                      </div>
                    ) : null}
                    {names.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {names.map((n) => (
                          <span
                            key={n}
                            className="rounded-full bg-sea/10 px-2 py-0.5 text-[11px] font-semibold text-sea"
                          >
                            {n}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <p className="mt-2 text-xs text-ink-soft">
                      {new Date(task.createdAt).toLocaleString("en-GB")}
                      {comments.length
                        ? ` · ${comments.length} progress comment${comments.length === 1 ? "" : "s"}`
                        : ""}
                    </p>
                  </div>
                  <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                    {task.status}
                  </span>
                </button>

                {open ? (
                  <div className="mt-4 space-y-4 border-t border-line pt-4">
                    {canManageTasks && task.status !== "done" ? (
                      <div className="grid gap-3 rounded-lg border border-line/80 bg-paper/50 p-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sea">
                            Urgency
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {TASK_URGENCY_OPTIONS.map((opt) => {
                              const currentUrgency =
                                metaEdits[task.id]?.urgency ??
                                task.urgency ??
                                "normal";
                              const active = currentUrgency === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() =>
                                    setMetaEdits((m) => ({
                                      ...m,
                                      [task.id]: {
                                        urgency: opt.value,
                                        dueDate:
                                          m[task.id]?.dueDate ??
                                          task.dueDate ??
                                          "",
                                      },
                                    }))
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                    active
                                      ? `${opt.badgeClass} ring-2 ring-sea/30`
                                      : "border-line bg-white text-ink-soft hover:text-ink"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-sea">
                          Deadline
                          <input
                            type="date"
                            className="input mt-1.5 py-1 text-xs font-normal"
                            value={
                              metaEdits[task.id]?.dueDate ?? task.dueDate ?? ""
                            }
                            onChange={(e) =>
                              setMetaEdits((m) => ({
                                ...m,
                                [task.id]: {
                                  urgency:
                                    m[task.id]?.urgency ??
                                    task.urgency ??
                                    "normal",
                                  dueDate: e.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="btn btn-secondary text-xs"
                          disabled={pending}
                          onClick={() => {
                            const draft = metaEdits[task.id] ?? {
                              urgency: task.urgency ?? "normal",
                              dueDate: task.dueDate ?? "",
                            };
                            startTransition(async () => {
                              try {
                                await updateTaskMeta({
                                  taskId: task.id,
                                  urgency: draft.urgency,
                                  dueDate: draft.dueDate || undefined,
                                });
                                setToast("Urgency & deadline updated.");
                                router.refresh();
                              } catch (err) {
                                setToast(
                                  err instanceof Error
                                    ? err.message
                                    : "Could not update.",
                                );
                              }
                            });
                          }}
                        >
                          Save
                        </button>
                      </div>
                    ) : null}

                    {canManageTasks && task.status !== "done" ? (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sea">
                          Assigned team members
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {assignees.map((a) => {
                            const checked = assignedIds.includes(a.userId);
                            return (
                              <label
                                key={a.userId}
                                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                                  checked
                                    ? "border-sea bg-sea/10 text-sea"
                                    : "border-line bg-white text-ink"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  className="accent-sea"
                                  checked={checked}
                                  onChange={() =>
                                    setSelections((s) => ({
                                      ...s,
                                      [task.id]: toggleInList(
                                        assignedIds,
                                        a.userId,
                                      ),
                                    }))
                                  }
                                />
                                <span>{a.name}</span>
                              </label>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary text-xs"
                          disabled={pending || assignedIds.length === 0}
                          onClick={() => allocate(task)}
                        >
                          Save assignees
                        </button>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sea">
                        Progress comments
                      </p>
                      {comments.length === 0 ? (
                        <p className="text-sm text-ink-soft">
                          No progress updates yet.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {comments.map((c) => (
                            <li
                              key={c.id}
                              className="rounded-lg border border-line/80 bg-paper/70 px-3 py-2"
                            >
                              <p className="text-xs font-semibold text-ink">
                                {c.authorName ?? "Team"}
                                <span className="ml-2 font-normal text-ink-soft">
                                  {new Date(c.createdAt).toLocaleString(
                                    "en-GB",
                                  )}
                                </span>
                              </p>
                              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                                {c.body}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <textarea
                          className="input min-h-[4.5rem] flex-1 text-sm"
                          placeholder="Post a progress update…"
                          value={drafts[task.id] ?? ""}
                          onChange={(e) =>
                            setDrafts((d) => ({
                              ...d,
                              [task.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-secondary self-end text-sm"
                          disabled={pending || !(drafts[task.id] ?? "").trim()}
                          onClick={() => postComment(task.id)}
                        >
                          Post
                        </button>
                      </div>
                    </div>

                    {task.status !== "done" ? (
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              await markTaskDone({ taskId: task.id });
                              setToast("Task marked done.");
                              router.refresh();
                            } catch (err) {
                              setToast(
                                err instanceof Error
                                  ? err.message
                                  : "Could not update.",
                              );
                            }
                          })
                        }
                      >
                        Mark done
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
