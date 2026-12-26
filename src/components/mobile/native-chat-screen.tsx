"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { sendChatMessage } from "@/server/actions/chat";
import type { PracticeChatMessage } from "@/lib/practice-tasks";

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

function extractClientCards(text: string) {
  const clients: Array<{
    href: string;
    name: string;
    subtitle: string;
    isPerson: boolean;
  }> = [];
  const cleanText = text
    .replace(CLIENT_TOKEN_RE, (_m, target, name, subtitle) => {
      const href = target.startsWith("/")
        ? target
        : `/clients/${encodeURIComponent(target)}`;
      clients.push({
        href,
        name,
        subtitle,
        isPerson: href.startsWith("/self-assessment/"),
      });
      return "";
    })
    .trim();
  return { cleanText, clients };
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
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (same(d, now)) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (same(d, y)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * Full-screen native iOS-style Team Chat (WhatsApp / Slack iOS pattern):
 * 1) Clean conversation list with search & unread pills
 * 2) Tap any conversation -> full-screen message thread with keyboard-safe
 *    16px composer (no auto-zoom, no overlapping floating bubbles).
 */
export function NativeChatScreen({
  currentUserId,
}: {
  currentUserId: string;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [unreadBySender, setUnreadBySender] = useState<Record<string, number>>(
    {},
  );
  // undefined = conversation list view; null = Practice Team Channel; string = DM peer userId
  const [activePeer, setActivePeer] = useState<string | null | undefined>(
    undefined,
  );
  const [messages, setMessages] = useState<PracticeChatMessage[]>([]);
  const [search, setSearch] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clients, setClients] = useState<ChatClient[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  const [attachedClient, setAttachedClient] = useState<ChatClient | null>(null);
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadInbox = useCallback(async () => {
    try {
      const res = await fetch("/api/chat?type=bootstrap", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setMembers(Array.isArray(data.members) ? data.members : []);
      setUnreadBySender(data.unread ?? {});
    } catch {
      /* ignore */
    }
  }, []);

  const loadMessages = useCallback(async (peer: string | null) => {
    try {
      const qs = peer ? `?peer=${encodeURIComponent(peer)}` : "";
      const res = await fetch(`/api/chat${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadInbox();
    const id = window.setInterval(loadInbox, 12000);
    return () => window.clearInterval(id);
  }, [loadInbox]);

  useEffect(() => {
    if (activePeer === undefined) return;
    void loadMessages(activePeer);
    const id = window.setInterval(() => void loadMessages(activePeer), 5000);
    return () => window.clearInterval(id);
  }, [activePeer, loadMessages]);

  useEffect(() => {
    if (activePeer !== undefined) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activePeer]);

  useEffect(() => {
    if (!clientPickerOpen || clients.length > 0) return;
    fetch("/api/chat?type=clients", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.clients)) setClients(d.clients);
      })
      .catch(() => {});
  }, [clientPickerOpen, clients.length]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter(
      (m) =>
        m.userId !== currentUserId &&
        (!q ||
          m.name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q)),
    );
  }, [members, currentUserId, search]);

  const activeName =
    activePeer === null
      ? "Team Channel"
      : members.find((m) => m.userId === activePeer)?.name ?? "Direct Message";

  function onFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    if (picked.size > 8 * 1024 * 1024) {
      e.target.value = "";
      return;
    }
    setFile(picked);
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (activePeer === undefined) return;
    const text = body.trim();
    const clientToken = attachedClient
      ? `[[client:${attachedClient.href}|${attachedClient.name}|${attachedClient.subtitle ?? ""}]]`
      : "";
    const combined = [text, clientToken].filter(Boolean).join("\n");
    if (!combined && !file) return;

    const fd = new FormData();
    fd.set("peerUserId", activePeer ?? "__team__");
    fd.set("body", combined);
    if (file) fd.set("file", file);

    startTransition(async () => {
      try {
        const res = await sendChatMessage(fd);
        if (!res.ok) return;
        setBody("");
        setFile(null);
        setAttachedClient(null);
        if (fileRef.current) fileRef.current.value = "";
        await loadMessages(activePeer);
        await loadInbox();
      } catch {
        /* ignore */
      }
    });
  }

  // ── 1. Conversation List View ──
  if (activePeer === undefined) {
    const teamUnread = unreadBySender["team"] ?? 0;
    return (
      <div className="flex flex-1 flex-col bg-white">
        <div className="border-b border-line/70 px-4 py-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search teammates…"
            className="w-full rounded-xl bg-[#f1f5f4] px-3.5 py-2.5 text-[16px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-sea/30"
          />
        </div>

        <ul className="divide-y divide-line/60">
          <li>
            <button
              type="button"
              onClick={() => setActivePeer(null)}
              className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left active:bg-[#f1f8f7]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sea text-sm font-bold text-white">
                ALL
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">Practice Team Channel</p>
                <p className="truncate text-xs text-ink-soft">
                  Everyone in your practice
                </p>
              </div>
              {teamUnread > 0 ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
                  {teamUnread}
                </span>
              ) : (
                <span className="text-ink-soft/60">›</span>
              )}
            </button>
          </li>

          {filteredMembers.map((m) => {
            const count = unreadBySender[m.userId] ?? 0;
            return (
              <li key={m.userId}>
                <button
                  type="button"
                  onClick={() => setActivePeer(m.userId)}
                  className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left active:bg-[#f1f8f7]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sea/12 text-sm font-bold text-sea">
                    {initialsOf(m.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{m.name}</p>
                    <p className="truncate text-xs text-ink-soft">{m.email}</p>
                  </div>
                  {count > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
                      {count}
                    </span>
                  ) : (
                    <span className="text-ink-soft/60">›</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  // ── 2. Active Conversation Thread View ──
  let lastDay = "";
  return (
    <div
      style={{
        height:
          "calc(100dvh - 120px - env(safe-area-inset-top) - env(safe-area-inset-bottom))",
      }}
      className="flex flex-col overflow-hidden bg-[#f5f8f7]"
    >
      {/* Conversation sub-header */}
      <div className="flex items-center gap-2.5 border-b border-line/70 bg-white px-3 py-2.5">
        <button
          type="button"
          onClick={() => setActivePeer(undefined)}
          className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-sm font-semibold text-sea active:opacity-60"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="15 18 9 12 15 6" />
          </svg>
          <span>Chats</span>
        </button>
        <div className="min-w-0 flex-1 text-center pr-12">
          <p className="truncate text-sm font-bold text-ink">{activeName}</p>
        </div>
      </div>

      {/* Messages scroll area */}
      <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-4">
        {messages.length === 0 ? (
          <p className="py-12 text-center text-sm text-ink-soft">
            No messages yet. Say hello below.
          </p>
        ) : (
          messages.map((msg) => {
            const mine = msg.senderUserId === currentUserId;
            const dLabel = dayLabel(msg.createdAt);
            const showDay = dLabel !== lastDay;
            lastDay = dLabel;
            const { cleanText, clients: cards } = extractClientCards(
              msg.body ?? "",
            );
            const time = new Date(msg.createdAt).toLocaleTimeString("en-GB", {
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div key={msg.id}>
                {showDay ? (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-full bg-black/[0.06] px-3 py-0.5 text-[11px] font-semibold text-ink-soft">
                      {dLabel}
                    </span>
                  </div>
                ) : null}
                <div
                  className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                >
                  {!mine && msg.senderName ? (
                    <span className="mb-0.5 px-1 text-[11px] font-medium text-ink-soft">
                      {msg.senderName}
                    </span>
                  ) : null}
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm ${
                      mine
                        ? "rounded-br-md bg-sea text-white"
                        : "rounded-bl-md border border-line/70 bg-white text-ink"
                    }`}
                  >
                    {cleanText ? (
                      <p className="whitespace-pre-wrap break-words">
                        {cleanText}
                      </p>
                    ) : null}
                    {cards.map((c) => (
                      <Link
                        key={c.href}
                        href={c.href}
                        className={`mt-1.5 block rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
                          mine
                            ? "border-white/25 bg-white/15 text-white"
                            : "border-sea/20 bg-sea/5 text-sea"
                        }`}
                      >
                        {c.name}
                        {c.subtitle ? (
                          <span className="block text-[10px] opacity-80">
                            {c.subtitle}
                          </span>
                        ) : null}
                      </Link>
                    ))}
                    {msg.filename ? (
                      <a
                        href={`/api/chat/file/${msg.id}`}
                        className={`mt-1.5 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold underline ${
                          mine ? "text-white" : "text-sea"
                        }`}
                      >
                        <span>📎</span>
                        <span className="max-w-[180px] truncate">
                          {msg.filename}
                        </span>
                      </a>
                    ) : null}
                    <span
                      className={`mt-1 block text-right text-[10px] ${
                        mine ? "text-white/75" : "text-ink-soft"
                      }`}
                    >
                      {time}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Client picker sheet */}
      {clientPickerOpen ? (
        <div className="border-t border-line bg-white px-3 py-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-ink">Link a client</span>
            <button
              type="button"
              onClick={() => setClientPickerOpen(false)}
              className="text-xs font-semibold text-ink-soft"
            >
              Close
            </button>
          </div>
          <input
            type="search"
            value={clientSearch}
            onChange={(e) => setClientSearch(e.target.value)}
            placeholder="Search name, date of birth, UTR, NI or phone"
            className="mb-2 w-full rounded-lg border border-line px-3 py-1.5 text-[16px]"
          />
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {clients
              .filter((c) => {
                const q = clientSearch.trim().toLowerCase();
                if (!q) return true;
                const qCompact = q.replace(/[\s\-./]+/g, "");
                return (
                  c.name.toLowerCase().includes(q) ||
                  (c.subtitle ?? "").toLowerCase().includes(q) ||
                  (c.searchText ?? "").includes(q) ||
                  (qCompact.length > 0 &&
                    (c.searchText ?? "").includes(qCompact))
                );
              })
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setAttachedClient(c);
                    setClientPickerOpen(false);
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-ink hover:bg-sea/10"
                >
                  {c.name}
                </button>
              ))}
          </div>
        </div>
      ) : null}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="border-t border-line/80 bg-white px-3 py-2.5"
      >
        {file || attachedClient ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {attachedClient ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sea/10 px-2.5 py-0.5 text-xs font-semibold text-sea">
                {attachedClient.name}
                <button
                  type="button"
                  onClick={() => setAttachedClient(null)}
                  className="ml-1"
                >
                  ×
                </button>
              </span>
            ) : null}
            {file ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sand px-2.5 py-0.5 text-xs font-semibold text-ink">
                📎 {file.name}
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                  className="ml-1"
                >
                  ×
                </button>
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setClientPickerOpen((v) => !v)}
            aria-label="Link client"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f1f5f4] text-ink-soft active:bg-sea/15"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 21h18" />
              <path d="M5 21V7l8-4v18" />
              <path d="M19 21V11l-6-4" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach file"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f1f5f4] text-ink-soft active:bg-sea/15"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
          </button>
          <input
            ref={fileRef}
            type="file"
            onChange={onFilePicked}
            className="hidden"
          />

          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={`Message ${activeName}…`}
            className="min-w-0 flex-1 rounded-full border border-line bg-[#f7faf9] px-4 py-2 text-[16px] text-ink placeholder:text-ink-soft focus:border-sea focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={pending || (!body.trim() && !file && !attachedClient)}
            className="flex h-10 shrink-0 items-center justify-center rounded-full bg-sea px-4 text-sm font-bold text-white disabled:opacity-40 active:scale-95"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
