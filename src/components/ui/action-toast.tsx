"use client";

import { useEffect } from "react";

/**
 * Floating confirmation popup shown after a user action succeeds
 * (e.g. invite sent, access updated, member removed).
 */
export function ActionToast({
  message,
  onClose,
  durationMs = 4500,
}: {
  message: string | null;
  onClose: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(t);
  }, [message, onClose, durationMs]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-sea/30 bg-ink px-4 py-3 text-sm text-white shadow-lg"
    >
      <span
        aria-hidden="true"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sea text-xs font-bold text-white"
      >
        ✓
      </span>
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="text-white/70 hover:text-white"
      >
        ×
      </button>
    </div>
  );
}
