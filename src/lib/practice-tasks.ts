export type PracticeTaskKind = "document" | "query";
export type PracticeTaskStatus =
  | "unallocated"
  | "allocated"
  | "done"
  | "cancelled";
export type PracticeTaskSource = "email" | "manual" | "forward";
export type TaskUrgency = "low" | "normal" | "high" | "urgent";

export const TASK_URGENCY_OPTIONS: Array<{
  value: TaskUrgency;
  label: string;
  badgeClass: string;
}> = [
  {
    value: "low",
    label: "Low",
    badgeClass: "border-line bg-sand/70 text-ink-soft",
  },
  {
    value: "normal",
    label: "Medium",
    badgeClass: "border-sea/30 bg-sea/10 text-sea",
  },
  {
    value: "high",
    label: "High",
    badgeClass: "border-amber-400/60 bg-amber-50 text-amber-900",
  },
  {
    value: "urgent",
    label: "Urgent",
    badgeClass: "border-red-300 bg-red-50 text-red-800",
  },
];

const TASK_META_RE = /^\[\[meta:(low|normal|high|urgent)\|([^\]]*)\]\]\n?/;

export function encodeTaskBodyWithMeta(
  body: string | null | undefined,
  urgency: TaskUrgency,
  dueDate: string | null | undefined,
): string | null {
  const clean = (body ?? "").replace(TASK_META_RE, "").trim();
  const due = (dueDate ?? "").trim();
  if (urgency === "normal" && !due) return clean || null;
  const header = `[[meta:${urgency}|${due}]]`;
  return clean ? `${header}\n${clean}` : header;
}

export function decodeTaskBodyMeta(raw: string | null | undefined): {
  body: string | null;
  urgency: TaskUrgency;
  dueDate: string | null;
} {
  if (!raw) return { body: null, urgency: "normal", dueDate: null };
  const m = raw.match(TASK_META_RE);
  if (!m) return { body: raw, urgency: "normal", dueDate: null };
  const urgency = (m[1] as TaskUrgency) || "normal";
  const dueDate = m[2]?.trim() || null;
  const body = raw.slice(m[0].length).trim() || null;
  return { body, urgency, dueDate };
}

export type PracticeTask = {
  id: string;
  practiceId: string;
  kind: PracticeTaskKind;
  status: PracticeTaskStatus;
  title: string;
  body: string | null;
  fromAddress: string | null;
  source: PracticeTaskSource;
  sourceEmailId: string | null;
  clientId: string | null;
  clientName?: string | null;
  assigneeUserId: string | null;
  assigneeName?: string | null;
  /** Multiple assigned team members (user IDs). */
  assigneeUserIds?: string[];
  /** Display names corresponding to `assigneeUserIds`. */
  assigneeNames?: string[];
  /** Unread assignment/comment notifications on this task for the current user. */
  unreadCount?: number;
  allocatedBy: string | null;
  allocatedAt: string | null;
  filename: string | null;
  contentType: string | null;
  storageKey: string | null;
  byteSize: number | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  commentCount?: number;
  urgency?: TaskUrgency;
  dueDate?: string | null;
};

export type PracticeTaskComment = {
  id: string;
  practiceId: string;
  taskId: string;
  authorUserId: string;
  authorName?: string | null;
  body: string;
  createdAt: string;
};

export type PracticeChatMessage = {
  id: string;
  practiceId: string;
  senderUserId: string;
  senderName: string;
  /** `null` = team-wide channel; non-null = 1-to-1 DM to that teammate. */
  recipientUserId: string | null;
  body: string;
  filename: string | null;
  contentType: string | null;
  byteSize: number | null;
  readAt: string | null;
  createdAt: string;
};
