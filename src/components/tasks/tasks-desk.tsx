"use client";

import { useState } from "react";
import { TaskInboxBanner } from "@/components/tasks/task-inbox-banner";
import { DocumentsPanel } from "@/components/tasks/documents-panel";
import { QueriesPanel } from "@/components/tasks/queries-panel";
import type {
  PracticeTask,
  PracticeTaskComment,
} from "@/lib/practice-tasks";
import type { ClientSearchOption } from "@/lib/client-search";

type Tab = "tasks" | "documents";

export function TasksDesk({
  inboxEmail,
  documents,
  queries,
  clients,
  assignees,
  commentsByTask,
  showDocuments = true,
  canManageTasks = false,
  initialTab = "tasks",
}: {
  inboxEmail: string;
  documents: PracticeTask[];
  queries: PracticeTask[];
  clients: ClientSearchOption[];
  assignees: Array<{ userId: string; name: string; email: string }>;
  commentsByTask: Record<string, PracticeTaskComment[]>;
  showDocuments?: boolean;
  canManageTasks?: boolean;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const unallocatedDocs = documents.filter(
    (t) => t.status === "unallocated",
  ).length;
  const unreadTasks = queries.reduce((sum, t) => sum + (t.unreadCount ?? 0), 0);

  return (
    <div className="space-y-6">
      {showDocuments ? <TaskInboxBanner inboxEmail={inboxEmail} /> : null}

      {showDocuments ? (
        <div className="flex gap-1 rounded-xl border border-line bg-white p-1">
          <button
            type="button"
            className={
              tab === "tasks"
                ? "flex flex-1 items-center justify-center gap-2 rounded-lg bg-sea px-3 py-2.5 text-sm font-semibold text-white"
                : "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-ink-soft hover:text-ink"
            }
            onClick={() => setTab("tasks")}
          >
            <span>Team tasks</span>
            {unreadTasks > 0 ? (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
                {unreadTasks}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            className={
              tab === "documents"
                ? "flex flex-1 items-center justify-center gap-2 rounded-lg bg-sea px-3 py-2.5 text-sm font-semibold text-white"
                : "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-ink-soft hover:text-ink"
            }
            onClick={() => setTab("documents")}
          >
            <span>Documents</span>
            {unallocatedDocs > 0 ? (
              <span className="rounded-full bg-ink/10 px-1.5 py-0.5 text-xs">
                {unallocatedDocs}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}

      {tab === "tasks" || !showDocuments ? (
        <QueriesPanel
          tasks={queries}
          clients={clients}
          assignees={assignees}
          commentsByTask={commentsByTask}
          canManageTasks={canManageTasks}
        />
      ) : (
        <DocumentsPanel tasks={documents} clients={clients} />
      )}
    </div>
  );
}
