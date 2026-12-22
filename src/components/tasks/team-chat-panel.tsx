"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  listChatMessages,
  listChatUnreadBySender,
  markChatThreadRead,
  sendChatMessage,
} from "@/server/actions/chat";
import type { PracticeChatMessage } from "@/lib/practice-tasks";
import { ActionToast } from "@/components/ui/action-toast";

type Member = { userId: string; name: string; email: string };

function formatBytes(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TeamChatPanel({
  currentUserId,
  members,
  initialMessages,
  initialUnreadBySender,
}: {
  currentUserId: string;
  members: Member[];
  initialMessages: PracticeChatMessage[];
  initialUnreadBySender: Record<string, number>;
}) {
  const teammates = members.filter((m) => m.userId !== currentUserId);
  const [selectedPeer, setSelectedPeer] = useState<string | null>(null); // null = Team channel
  const [messages, setMessages] =
    useState<PracticeChatMessage[]>(initialMessages);
  const [unread, setUnread] = useState<Record<string, number>>(
    initialUnreadBySender,
  );
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadThread = useCallback(async (peer: string | null) => {
    const [msgs, counts] = await Promise.all([
      listChatMessages(peer),
      listChatUnreadBySender(),
    ]);
    setMessages(msgs);
    setUnread(counts);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (selectedPeer) {
        await markChatThreadRead(selectedPeer);
      }
      if (!active) return;
      await loadThread(selectedPeer);
    })();
    const id = window.setInterval(() => {
      void loadThread(selectedPeer);
    }, 8000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [selectedPeer, loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedPeer]);

  const activeTitle =
    selectedPeer === null
      ? "Team channel"
      : (teammates.find((m) => m.userId === selectedPeer)?.name ??
        "Direct message");

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() && !file) return;
    const fd = new FormData();
    fd.set("peerUserId", selectedPeer ?? "__team__");
    fd.set("body", body.trim());
    if (file) fd.set("file", file);

    startTransition(async () => {
      const res = await sendChatMessage(fd);
      if (!res.ok) {
        setToast(res.error);
        return;
      }
      setBody("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadThread(selectedPeer);
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[15rem_1fr]">
      <ActionToast message={toast} onClose={() => setToast(null)} />

      {/* Sidebar: team channel + direct messages */}
      <aside className="panel flex flex-col divide-y divide-line overflow-hidden">
        <div className="bg-sand/50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            Channels &amp; team
          </p>
        </div>
        <nav className="flex flex-col p-2">
          <button
            type="button"
            onClick={() => setSelectedPeer(null)}
            className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium ${
              selectedPeer === null
                ? "bg-sea text-white"
                : "text-ink hover:bg-sand/70"
            }`}
          >
            <span># Team channel</span>
          </button>

          <p className="mt-3 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
            Direct messages
          </p>
          {teammates.length === 0 ? (
            <p className="px-3 py-2 text-xs text-ink-soft">
              Invite team members in Settings → Team to message them here.
            </p>
          ) : (
            teammates.map((m) => {
              const count = unread[m.userId] ?? 0;
              const active = selectedPeer === m.userId;
              return (
                <button
                  key={m.userId}
                  type="button"
                  onClick={() => setSelectedPeer(m.userId)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                    active
                      ? "bg-sea text-white"
                      : "text-ink hover:bg-sand/70"
                  }`}
                >
                  <span className="min-w-0 truncate font-medium">{m.name}</span>
                  {count > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </nav>
      </aside>

      {/* Main thread */}
      <div className="panel flex h-[34rem] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-line bg-sand/40 px-4 py-3">
          <div>
            <p className="font-semibold text-ink">{activeTitle}</p>
            <p className="text-xs text-ink-soft">
              {selectedPeer === null
                ? "Visible to everyone in your practice"
                : "Private direct message · files up to 10 MB"}
            </p>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto bg-paper/40 p-4">
          {messages.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-soft">
              No messages yet. Say hello or share a file below.
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderUserId === currentUserId;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                >
                  <span className="mb-1 px-1 text-[11px] text-ink-soft">
                    {mine ? "You" : m.senderName} ·{" "}
                    {new Date(m.createdAt).toLocaleTimeString("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <div
                    className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${
                      mine
                        ? "bg-sea text-white"
                        : "border border-line bg-white text-ink"
                    }`}
                  >
                    {m.body ? (
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    ) : null}
                    {m.filename ? (
                      <a
                        href={`/api/chat/file/${encodeURIComponent(m.id)}`}
                        download={m.filename}
                        className={`mt-2 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                          mine
                            ? "border-white/30 bg-white/15 text-white hover:bg-white/25"
                            : "border-line bg-sand/50 text-sea hover:bg-sand"
                        }`}
                      >
                        <span aria-hidden="true">📎</span>
                        <span className="truncate">{m.filename}</span>
                        {m.byteSize ? (
                          <span className="shrink-0 opacity-75">
                            ({formatBytes(m.byteSize)})
                          </span>
                        ) : null}
                      </a>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSend}
          className="border-t border-line bg-white p-3"
        >
          {file ? (
            <div className="mb-2 flex items-center justify-between rounded-lg border border-sea/30 bg-sea/5 px-3 py-1.5 text-xs text-ink">
              <span className="truncate">
                📎 <strong>{file.name}</strong> ({formatBytes(file.size)})
              </span>
              <button
                type="button"
                className="ml-2 font-semibold text-ink-soft hover:text-ink"
                onClick={() => {
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
              >
                Remove
              </button>
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <label className="btn btn-secondary shrink-0 cursor-pointer px-3 py-2 text-xs">
              📎 File
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <input
              type="text"
              className="input flex-1 text-sm"
              placeholder={`Message ${activeTitle}…`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary shrink-0 px-4 py-2 text-sm"
              disabled={pending || (!body.trim() && !file)}
            >
              {pending ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
