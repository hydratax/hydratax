"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { sendChatMessage } from "@/server/actions/chat";
import type { PracticeChatMessage } from "@/lib/practice-tasks";
import { CLIENT_SEARCH_PLACEHOLDER } from "@/lib/client-search";

type Member = { userId: string; name: string; email: string };
type ChatClient = {
  id: string;
  href: string;
  name: string;
  subtitle: string | null;
  kind: "company" | "person";
  searchText?: string;
};

const CLIENT_TOKEN_RE = /\[\[client:([^|\]]+)\|([^|\]]+)\|([^\]]*)\]\]/g;

function extractClientCards(text: string): {
  cleanText: string;
  clients: Array<{ href: string; name: string; subtitle: string; isPerson: boolean }>;
} {
  const clients: Array<{ href: string; name: string; subtitle: string; isPerson: boolean }> = [];
  const cleanText = text
    .replace(CLIENT_TOKEN_RE, (_m, target, name, subtitle) => {
      const href = target.startsWith("/")
        ? target
        : `/clients/${encodeURIComponent(target)}`;
      const isPerson = href.startsWith("/self-assessment/");
      clients.push({ href, name, subtitle, isPerson });
      return "";
    })
    .trim();
  return { cleanText, clients };
}

const EMOJIS = [
  "😀", "😊", "😂", "🙌", "👍", "👏", "❤️", "🎉",
  "🔥", "✅", "👀", "🤔", "🙏", "👌", "💯", "✨",
  "📄", "📎", "💼", "💷", "📅", "⏰", "⚠️", "🚀",
];

const QUICK_REACTIONS = ["👍", "❤️", "✅", "🎉", "👀"];

function formatBytes(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Today";
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (sameDay(d, yest)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function isImageType(contentType: string | null, filename: string | null): boolean {
  if (contentType?.startsWith("image/")) return true;
  return Boolean(filename && /\.(png|jpe?g|gif|webp)$/i.test(filename));
}

/**
 * Floating Microsoft Teams–style internal chat bubble, positioned on the right
 * directly above the Help bubble on every logged-in screen.
 */
export function TeamChatBubble({
  currentUserId,
  initialUnreadCount = 0,
}: {
  currentUserId: string;
  initialUnreadCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<string | null>(null);
  const [messages, setMessages] = useState<PracticeChatMessage[]>([]);
  const [unreadBySender, setUnreadBySender] = useState<Record<string, number>>(
    {},
  );
  const [unreadTotal, setUnreadTotal] = useState(initialUnreadCount);
  const [memberSearch, setMemberSearch] = useState("");
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearch, setMsgSearch] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clients, setClients] = useState<ChatClient[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  const [attachedClient, setAttachedClient] = useState<ChatClient | null>(null);
  const [replyTo, setReplyTo] = useState<PracticeChatMessage | null>(null);
  const [reactions, setReactions] = useState<Record<string, string[]>>({});
  const [dragOver, setDragOver] = useState(false);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const teammates = useMemo(
    () =>
      members
        .filter((m) => m.userId !== currentUserId)
        .filter(
          (m) =>
            !memberSearch.trim() ||
            m.name.toLowerCase().includes(memberSearch.toLowerCase()) ||
            m.email.toLowerCase().includes(memberSearch.toLowerCase()),
        ),
    [members, currentUserId, memberSearch],
  );

  const activePeer = useMemo(
    () => members.find((m) => m.userId === selectedPeer) ?? null,
    [members, selectedPeer],
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    const qCompact = q.replace(/[\s\-./]+/g, "");
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.subtitle ?? "").toLowerCase().includes(q) ||
        (c.searchText ?? "").includes(q) ||
        (qCompact.length > 0 && (c.searchText ?? "").includes(qCompact)),
    );
  }, [clients, clientSearch]);

  const visibleMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        (m.filename ?? "").toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q),
    );
  }, [messages, msgSearch]);

  const threadCacheRef = useRef<Record<string, PracticeChatMessage[]>>({});
  const activeKeyRef = useRef<string>("__team__");
  const bootstrappedRef = useRef(false);
  const clientsLoadedRef = useRef(false);
  const [clientsLoading, setClientsLoading] = useState(false);

  const loadClientsFast = useCallback(async () => {
    if (clientsLoadedRef.current) return;
    clientsLoadedRef.current = true;
    // Instant hydrate from sessionStorage if already fetched during this browser session
    try {
      const raw = window.sessionStorage.getItem("hydratax:chat-clients-v4");
      if (raw) {
        const parsed = JSON.parse(raw) as {
          ts?: number;
          clients?: Array<{
            id: string;
            href: string;
            name: string;
            subtitle: string | null;
            kind: "company" | "person";
          }>;
        };
        if (
          parsed?.ts &&
          Date.now() - parsed.ts < 120_000 &&
          Array.isArray(parsed.clients)
        ) {
          setClients(parsed.clients);
          return;
        }
      }
    } catch {
      /* ignore storage errors */
    }
    setClientsLoading(true);
    try {
      const res = await fetch("/api/chat?type=clients", { cache: "no-store" });
      if (!res.ok) {
        clientsLoadedRef.current = false;
        return;
      }
      const data = (await res.json()) as {
        clients?: Array<{
          id: string;
          href: string;
          name: string;
          subtitle: string | null;
          kind: "company" | "person";
        }>;
      };
      if (Array.isArray(data.clients)) {
        setClients(data.clients);
        try {
          window.sessionStorage.setItem(
            "hydratax:chat-clients-v4",
            JSON.stringify({ ts: Date.now(), clients: data.clients }),
          );
        } catch {
          /* ignore quota errors */
        }
      }
    } catch {
      clientsLoadedRef.current = false;
    } finally {
      setClientsLoading(false);
    }
  }, []);

  const bootstrapAllThreads = useCallback(async () => {
    try {
      const res = await fetch("/api/chat?type=bootstrap", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        members?: Array<{ userId: string; name: string; email: string }>;
        unread?: Record<string, number>;
        threads?: Record<string, PracticeChatMessage[]>;
      };
      if (Array.isArray(data.members)) {
        setMembers(data.members);
      }
      if (data.unread) {
        setUnreadBySender(data.unread);
        setUnreadTotal(
          Object.values(data.unread).reduce((s, n) => s + n, 0),
        );
      }
      if (data.threads && typeof data.threads === "object") {
        bootstrappedRef.current = true;
        for (const [k, list] of Object.entries(data.threads)) {
          threadCacheRef.current[k] = list;
        }
        const curKey = activeKeyRef.current;
        setMessages(threadCacheRef.current[curKey] ?? []);
      }
    } catch {
      /* ignore transient network error */
    }
  }, []);

  const refreshThread = useCallback(async (peer: string | null) => {
    const key = peer ?? "__team__";
    try {
      const res = await fetch(
        `/api/chat?type=messages&peer=${encodeURIComponent(key)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        messages?: PracticeChatMessage[];
        unread?: Record<string, number>;
      };
      if (Array.isArray(data.messages)) {
        threadCacheRef.current[key] = data.messages;
        if (activeKeyRef.current === key) {
          setMessages(data.messages);
        }
      }
      if (data.unread) {
        setUnreadBySender(data.unread);
        setUnreadTotal(
          Object.values(data.unread).reduce((s, n) => s + n, 0),
        );
      }
    } catch {
      /* ignore transient network error */
    }
  }, []);

  // Preload ALL threads + members + client directory once when chat opens
  useEffect(() => {
    if (!open) return;
    void loadClientsFast();
    if (!bootstrappedRef.current) {
      void bootstrapAllThreads();
    }
  }, [open, loadClientsFast, bootstrapAllThreads]);

  useEffect(() => {
    if (!open) return;
    const key = selectedPeer ?? "__team__";
    activeKeyRef.current = key;
    // Instant UI switch from per-thread cache (0ms latency!)
    setMessages(threadCacheRef.current[key] ?? []);

    // Fire-and-forget non-blocking mark_read + optimistic unread badge clear
    if (selectedPeer) {
      setUnreadBySender((prev) => {
        if (!prev[selectedPeer]) return prev;
        const next = { ...prev };
        delete next[selectedPeer];
        setUnreadTotal(Object.values(next).reduce((s, n) => s + n, 0));
        return next;
      });
      void fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_read", peerUserId: selectedPeer }),
      });
    }

    // Only hit the network on thread switch if we haven't bootstrapped all threads yet
    if (!bootstrappedRef.current) {
      void refreshThread(selectedPeer);
    }
    const id = window.setInterval(() => {
      if (document.hidden) return;
      void refreshThread(selectedPeer);
    }, 8000);
    return () => {
      window.clearInterval(id);
    };
  }, [open, selectedPeer, refreshThread]);

  useEffect(() => {
    if (open && !msgSearch.trim()) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, open, selectedPeer, msgSearch]);

  function insertEmoji(emoji: string) {
    setBody((prev) => `${prev}${emoji}`);
    setEmojiOpen(false);
    textareaRef.current?.focus();
  }

  function toggleReaction(msgId: string, emoji: string) {
    setReactions((prev) => {
      const list = prev[msgId] ?? [];
      return {
        ...prev,
        [msgId]: list.includes(emoji)
          ? list.filter((e) => e !== emoji)
          : [...list, emoji],
      };
    });
  }

  function submitMessage() {
    const trimmed = body.trim();
    if (!trimmed && !file && !attachedClient) return;
    const clientToken = attachedClient
      ? `[[client:${attachedClient.href}|${attachedClient.name.replace(/[|\]]/g, "")}|${attachedClient.subtitle ?? ""}]]`
      : "";
    const withClient = [clientToken, trimmed].filter(Boolean).join("\n");
    const composed = replyTo
      ? `> ${replyTo.senderName}: ${(replyTo.body || replyTo.filename || "").slice(0, 80)}\n${withClient}`
      : withClient;

    const fd = new FormData();
    fd.set("peerUserId", selectedPeer ?? "__team__");
    fd.set("body", composed);
    if (file) fd.set("file", file);

    startTransition(async () => {
      const res = await sendChatMessage(fd);
      if (!res.ok) return;
      setBody("");
      setFile(null);
      setAttachedClient(null);
      setReplyTo(null);
      setEmojiOpen(false);
      setClientPickerOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await refreshThread(selectedPeer);
    });
  }

  return (
    <div className="pointer-events-none fixed bottom-5 right-4 z-[55] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) setFile(dropped);
          }}
          className={`pointer-events-auto flex flex-col overflow-hidden bg-white shadow-2xl transition-all fixed inset-0 z-[80] h-[100dvh] w-screen rounded-none border-0 sm:relative sm:inset-auto sm:z-auto sm:rounded-2xl sm:border sm:border-line ${
            expanded
              ? "sm:h-[40rem] sm:max-h-[calc(100vh-8rem)] sm:w-[46rem] sm:max-w-[calc(100vw-2rem)]"
              : "sm:h-[33rem] sm:max-h-[calc(100vh-8rem)] sm:w-[35rem] sm:max-w-[calc(100vw-2rem)]"
          }`}
        >
          {dragOver ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-sea/15 backdrop-blur-[1px]">
              <div className="rounded-xl border-2 border-dashed border-sea bg-white px-6 py-4 text-sm font-semibold text-sea shadow-md">
                Drop file to attach
              </div>
            </div>
          ) : null}

          {/* Top bar */}
          <div className="flex items-center justify-between bg-sea px-4 py-2.5 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-sm">
                💬
              </span>
              <div>
                <p className="text-sm font-semibold leading-tight">Team Chat</p>
                <p className="text-[11px] text-white/80">
                  {activePeer ? activePeer.name : "# Team channel"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Search messages"
                onClick={() => {
                  setMsgSearchOpen((v) => !v);
                  setMsgSearch("");
                }}
                className="rounded-lg px-2 py-1 text-xs font-medium text-white/85 hover:bg-white/15 hover:text-white"
              >
                🔍
              </button>
              <button
                type="button"
                title={expanded ? "Compact size" : "Expand chat"}
                onClick={() => setExpanded((v) => !v)}
                className="hidden rounded-lg px-2 py-1 text-xs font-medium text-white/85 hover:bg-white/15 hover:text-white sm:inline-flex"
              >
                {expanded ? "↙" : "↗"}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close team chat"
                className="rounded-lg px-2 py-1 text-base leading-none text-white/85 hover:bg-white/15 hover:text-white"
              >
                ×
              </button>
            </div>
          </div>

          {/* Body: Teams-style sidebar + thread */}
          <div className="flex min-h-0 flex-1">
            {/* Sidebar */}
            <aside className="hidden w-44 shrink-0 flex-col border-r border-line bg-sand/35 sm:flex">
              <div className="p-2">
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Find teammate…"
                  className="w-full rounded-lg border border-line bg-white px-2.5 py-1 text-xs text-ink placeholder:text-ink-soft focus:border-sea focus:outline-none"
                />
              </div>
              <nav className="flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-2">
                <p className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                  Channels
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPeer(null);
                    setReplyTo(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium transition ${
                    selectedPeer === null
                      ? "bg-sea/15 font-semibold text-sea"
                      : "text-ink hover:bg-white"
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sea/15 text-[11px] font-bold text-sea">
                    #
                  </span>
                  <span className="truncate">Team channel</span>
                </button>

                <p className="px-2 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                  Direct messages
                </p>
                {teammates.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-ink-soft">
                    No teammates found.
                  </p>
                ) : (
                  teammates.map((m) => {
                    const count = unreadBySender[m.userId] ?? 0;
                    const active = selectedPeer === m.userId;
                    return (
                      <button
                        key={m.userId}
                        type="button"
                        onClick={() => {
                          setSelectedPeer(m.userId);
                          setReplyTo(null);
                        }}
                        className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                          active
                            ? "bg-sea/15 font-semibold text-sea"
                            : "text-ink hover:bg-white"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink/10 text-[10px] font-bold text-ink">
                            {initialsOf(m.name)}
                            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white" />
                          </span>
                          <span className="truncate">{m.name}</span>
                        </span>
                        {count > 0 ? (
                          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
                            {count}
                          </span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </nav>
            </aside>

            {/* Main conversation */}
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Mobile channel picker */}
              <div className="border-b border-line bg-sand/40 px-3 py-1.5 sm:hidden">
                <select
                  aria-label="Select conversation"
                  className="input w-full py-1 text-xs"
                  value={selectedPeer ?? "__team__"}
                  onChange={(e) =>
                    setSelectedPeer(
                      e.target.value === "__team__" ? null : e.target.value,
                    )
                  }
                >
                  <option value="__team__"># Team channel</option>
                  {teammates.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              {msgSearchOpen ? (
                <div className="flex items-center gap-2 border-b border-line bg-sand/30 px-3 py-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={msgSearch}
                    onChange={(e) => setMsgSearch(e.target.value)}
                    placeholder="Search in this conversation…"
                    className="w-full rounded-md border border-line bg-white px-2.5 py-1 text-xs focus:border-sea focus:outline-none"
                  />
                  {msgSearch ? (
                    <button
                      type="button"
                      onClick={() => setMsgSearch("")}
                      className="text-xs font-semibold text-ink-soft hover:text-ink"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Scrollable message list */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-paper/40 p-3">
                {visibleMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-sea/10 text-xl">
                      👋
                    </span>
                    <p className="mt-2 text-xs font-semibold text-ink">
                      {msgSearch
                        ? "No matching messages"
                        : activePeer
                          ? `Start chatting with ${activePeer.name}`
                          : "Welcome to # Team channel"}
                    </p>
                  </div>
                ) : (
                  visibleMessages.map((m, idx) => {
                    const mine = m.senderUserId === currentUserId;
                    const prev = idx > 0 ? visibleMessages[idx - 1] : null;
                    const showDate =
                      !prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt);
                    const msgReactions = reactions[m.id] ?? [];
                    const imgAttachment = isImageType(m.contentType, m.filename);

                    return (
                      <div key={m.id}>
                        {showDate ? (
                          <div className="my-2 flex items-center gap-2">
                            <span className="h-px flex-1 bg-line" />
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">
                              {dayLabel(m.createdAt)}
                            </span>
                            <span className="h-px flex-1 bg-line" />
                          </div>
                        ) : null}

                        <div
                          className={`group flex items-end gap-2 ${
                            mine ? "flex-row-reverse" : "flex-row"
                          }`}
                        >
                          {!mine ? (
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sea/15 text-[10px] font-bold text-sea">
                              {initialsOf(m.senderName)}
                            </span>
                          ) : null}

                          <div
                            className={`flex max-w-[82%] flex-col ${
                              mine ? "items-end" : "items-start"
                            }`}
                          >
                            <div className="mb-0.5 flex items-center gap-1.5 px-1 text-[10px] text-ink-soft">
                              <span className="font-semibold text-ink/80">
                                {mine ? "You" : m.senderName}
                              </span>
                              <span>
                                {new Date(m.createdAt).toLocaleTimeString(
                                  "en-GB",
                                  { hour: "2-digit", minute: "2-digit" },
                                )}
                              </span>
                            </div>

                            <div className="relative">
                              <div
                                className={`rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-xs ${
                                  mine
                                    ? "rounded-br-sm bg-sea text-white"
                                    : "rounded-bl-sm border border-line bg-white text-ink"
                                }`}
                              >
                                {(() => {
                                  const { cleanText, clients: cards } =
                                    extractClientCards(m.body || "");
                                  return (
                                    <>
                                      {cards.map((c, ci) => (
                                        <Link
                                          key={`${c.href}-${ci}`}
                                          href={c.href}
                                          onClick={() => setOpen(false)}
                                          className={`mb-1.5 flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                                            mine
                                              ? "border-white/25 bg-white/15 text-white hover:bg-white/25"
                                              : "border-sea/25 bg-sea/5 text-ink hover:bg-sea/10"
                                          }`}
                                        >
                                          <span className="flex min-w-0 items-center gap-2">
                                            <span
                                              aria-hidden="true"
                                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/20 text-sm"
                                            >
                                              {c.isPerson ? "👤" : "🏢"}
                                            </span>
                                            <span className="min-w-0">
                                              <span className="block truncate text-xs font-semibold">
                                                {c.name}
                                              </span>
                                              {c.subtitle ? (
                                                <span className="block text-[10px] opacity-80">
                                                  {c.subtitle}
                                                </span>
                                              ) : null}
                                            </span>
                                          </span>
                                          <span className="shrink-0 text-[10px] font-bold">
                                            Open →
                                          </span>
                                        </Link>
                                      ))}
                                      {cleanText ? (
                                        <p className="whitespace-pre-wrap break-words">
                                          {cleanText}
                                        </p>
                                      ) : null}
                                    </>
                                  );
                                })()}

                                {m.filename ? (
                                  <div className={m.body ? "mt-2" : ""}>
                                    {imgAttachment ? (
                                      <a
                                        href={`/api/chat/file/${encodeURIComponent(m.id)}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="block overflow-hidden rounded-lg border border-black/10"
                                      >
                                        <img
                                          src={`/api/chat/file/${encodeURIComponent(m.id)}`}
                                          alt={m.filename}
                                          className="max-h-40 w-auto object-cover"
                                        />
                                      </a>
                                    ) : null}
                                    <a
                                      href={`/api/chat/file/${encodeURIComponent(m.id)}`}
                                      download={m.filename}
                                      className={`mt-1 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                                        mine
                                          ? "border-white/30 bg-white/15 text-white hover:bg-white/25"
                                          : "border-line bg-sand/50 text-sea hover:bg-sand"
                                      }`}
                                    >
                                      <span aria-hidden="true">📎</span>
                                      <span className="truncate">
                                        {m.filename}
                                      </span>
                                      {m.byteSize ? (
                                        <span className="shrink-0 opacity-75">
                                          ({formatBytes(m.byteSize)})
                                        </span>
                                      ) : null}
                                    </a>
                                  </div>
                                ) : null}
                              </div>

                              {/* Hover toolbar: quick reactions + reply */}
                              <div
                                className={`absolute -top-6 hidden items-center gap-0.5 rounded-full border border-line bg-white px-1.5 py-0.5 shadow-md group-hover:flex ${
                                  mine ? "right-0" : "left-0"
                                }`}
                              >
                                {QUICK_REACTIONS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => toggleReaction(m.id, emoji)}
                                    className="rounded-full px-1 text-xs hover:bg-sand"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  title="Reply"
                                  onClick={() => {
                                    setReplyTo(m);
                                    textareaRef.current?.focus();
                                  }}
                                  className="ml-0.5 rounded-full px-1.5 text-[10px] font-semibold text-ink-soft hover:bg-sand hover:text-ink"
                                >
                                  ↩
                                </button>
                              </div>
                            </div>

                            {msgReactions.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1 px-1">
                                {msgReactions.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => toggleReaction(m.id, emoji)}
                                    className="rounded-full border border-line bg-white px-1.5 py-0.5 text-[11px] shadow-2xs hover:bg-sand"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {/* Composer */}
              <div className="relative border-t border-line bg-white p-2.5">
                {emojiOpen ? (
                  <div className="absolute bottom-full left-2.5 mb-2 grid w-64 grid-cols-8 gap-1 rounded-xl border border-line bg-white p-2 shadow-xl">
                    {EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => insertEmoji(emoji)}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-base hover:bg-sand"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                ) : null}

                {clientPickerOpen ? (
                  <div className="absolute bottom-full left-2.5 mb-2 flex max-h-60 w-72 flex-col overflow-hidden rounded-xl border border-line bg-white shadow-xl">
                    <div className="border-b border-line p-2">
                      <input
                        type="text"
                        autoFocus
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                        placeholder={CLIENT_SEARCH_PLACEHOLDER}
                        className="w-full rounded-lg border border-line px-2.5 py-1 text-xs focus:border-sea focus:outline-none"
                      />
                    </div>
                    <div className="flex-1 overflow-y-auto p-1">
                      {filteredClients.length === 0 ? (
                        <p className="px-2 py-3 text-center text-xs text-ink-soft">
                          {clientsLoading ? "Loading clients…" : "No matching clients."}
                        </p>
                      ) : (
                        filteredClients.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setAttachedClient(c);
                              setClientPickerOpen(false);
                              setClientSearch("");
                              textareaRef.current?.focus();
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-sand"
                          >
                            <span className="truncate font-medium text-ink">
                              {c.kind === "person" ? "👤" : "🏢"} {c.name}
                            </span>
                            {c.subtitle ? (
                              <span className="shrink-0 text-[10px] text-ink-soft">
                                {c.subtitle}
                              </span>
                            ) : null}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                ) : null}

                {attachedClient ? (
                  <div className="mb-1.5 flex items-center justify-between rounded-lg border border-sea/30 bg-sea/5 px-2.5 py-1 text-[11px] text-ink">
                    <span className="truncate">
                      {attachedClient.kind === "person" ? "👤" : "🏢"}{" "}
                      <strong>{attachedClient.name}</strong>
                      {attachedClient.subtitle
                        ? ` (${attachedClient.subtitle})`
                        : ""}
                    </span>
                    <button
                      type="button"
                      className="ml-2 font-semibold text-ink-soft hover:text-ink"
                      onClick={() => setAttachedClient(null)}
                    >
                      ×
                    </button>
                  </div>
                ) : null}

                {replyTo ? (
                  <div className="mb-1.5 flex items-center justify-between rounded-lg border-l-2 border-sea bg-sand/50 px-2.5 py-1 text-[11px] text-ink-soft">
                    <span className="truncate">
                      Replying to <strong>{replyTo.senderName}</strong>:{" "}
                      {replyTo.body || replyTo.filename}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="ml-2 font-semibold hover:text-ink"
                    >
                      ×
                    </button>
                  </div>
                ) : null}

                {file ? (
                  <div className="mb-1.5 flex items-center justify-between rounded-lg border border-sea/30 bg-sea/5 px-2.5 py-1 text-[11px] text-ink">
                    <span className="truncate">
                      📎 <strong>{file.name}</strong> ({formatBytes(file.size)})
                    </span>
                    <button
                      type="button"
                      className="ml-2 font-semibold text-ink-soft hover:text-ink"
                      onClick={() => {
                        setFile(null);
                        if (fileInputRef.current)
                          fileInputRef.current.value = "";
                      }}
                    >
                      ×
                    </button>
                  </div>
                ) : null}

                <div className="flex items-end gap-1.5">
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title="Emoji"
                      onClick={() => {
                        setEmojiOpen((v) => !v);
                        setClientPickerOpen(false);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-sand/40 text-sm hover:bg-sand"
                    >
                      😊
                    </button>
                    <button
                      type="button"
                      title="Attach client profile"
                      onClick={() => {
                        const next = !clientPickerOpen;
                        setClientPickerOpen(next);
                        setEmojiOpen(false);
                        if (next && !clientsLoadedRef.current) {
                          void loadClientsFast();
                        }
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-sand/40 text-sm hover:bg-sand"
                    >
                      🏢
                    </button>
                    <label
                      title="Attach file (up to 10 MB)"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-line bg-sand/40 text-sm hover:bg-sand"
                    >
                      📎
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="sr-only"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>

                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitMessage();
                      }
                    }}
                    placeholder={`Message ${activePeer ? activePeer.name : "# Team channel"}…`}
                    className="max-h-24 min-h-[2rem] flex-1 resize-none rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-soft focus:border-sea focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={pending || (!body.trim() && !file && !attachedClient)}
                    onClick={submitMessage}
                    className="btn btn-primary h-8 shrink-0 px-3 py-1 text-xs disabled:opacity-50"
                  >
                    {pending ? "…" : "Send"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating trigger button stacked right above Help bubble */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open internal team chat"
        className="pointer-events-auto relative inline-flex items-center gap-2 rounded-full border border-sea/20 bg-sea px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-sea/90"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        <span>Team chat</span>
        {unreadTotal > 0 ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-white ring-2 ring-white">
            {unreadTotal > 99 ? "99+" : unreadTotal}
          </span>
        ) : null}
      </button>
    </div>
  );
}
