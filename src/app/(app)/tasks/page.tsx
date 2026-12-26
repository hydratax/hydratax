import { TasksDesk } from "@/components/tasks/tasks-desk";
import { listClients } from "@/server/actions/clients";
import { listTaskClientOptions } from "@/server/clients/task-client-options";
import {
  getPracticeTaskInbox,
  listPracticeTasks,
  listTaskAssignees,
  listTaskComments,
} from "@/server/actions/tasks";
import { requireSession } from "@/server/auth/session";
import { canAccessModule } from "@/lib/access";
import type { PracticeTaskComment } from "@/lib/practice-tasks";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireSession();
  const sp = await searchParams;
  const canSeeDocuments = canAccessModule(session.moduleAccesses, "clients");
  const canManageTasks =
    session.role !== "readonly" &&
    (session.role === "owner" ||
      session.role === "admin" ||
      session.moduleAccesses.includes("full") ||
      session.moduleAccesses.includes("admin"));

  const [inbox, documents, queries, clients, assignees] = await Promise.all([
    getPracticeTaskInbox(),
    canSeeDocuments ? listPracticeTasks("document") : Promise.resolve([]),
    listPracticeTasks("query"),
    canSeeDocuments ? listClients() : Promise.resolve([]),
    listTaskAssignees(),
  ]);

  const commentsByTask: Record<string, PracticeTaskComment[]> = {};
  await Promise.all(
    queries.map(async (q) => {
      commentsByTask[q.id] = await listTaskComments(q.id);
    }),
  );

  const initialTab =
    sp.tab === "documents" && canSeeDocuments ? "documents" : "tasks";

  return (
    <div className="space-y-6">
      <div className="hydra-native-hide-intro">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
          Practice desk
        </p>
        <h1 className="display mt-2 text-4xl text-ink md:text-5xl">Tasks</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Allocate tasks to one or more team members, set urgency and deadlines,
          and track progress comments.
        </p>
      </div>

      <TasksDesk
        inboxEmail={inbox.inboxEmail}
        documents={documents}
        queries={queries}
        clients={await listTaskClientOptions(clients)}
        assignees={assignees}
        commentsByTask={commentsByTask}
        showDocuments={canSeeDocuments}
        canManageTasks={canManageTasks}
        initialTab={initialTab}
      />
    </div>
  );
}
