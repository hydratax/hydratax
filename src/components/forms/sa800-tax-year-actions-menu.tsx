"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { createPortal } from "react-dom";

export type Sa800TaxYearActionsContext = {
  clientId: string;
  clientName: string;
  contactEmail?: string | null;
  taxYearLabel: string;
  statusLabel?: string | null;
  returnId?: string | null;
};

/**
 * Popup actions for one partnership tax year — same sheet style as SA100.
 */
export function Sa800TaxYearActionsMenu({
  ctx,
  onOpenReturn,
  onDelete,
  className,
  label = "▾",
}: {
  ctx: Sa800TaxYearActionsContext;
  onOpenReturn: () => void;
  onDelete: () => void;
  className?: string;
  label?: string;
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const sheet =
    open && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-ink/45 p-3 sm:items-center sm:p-6"
            onClick={() => setOpen(false)}
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="flex w-full max-w-lg flex-col rounded-2xl border border-line bg-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  {ctx.statusLabel ? (
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-sea">
                      {ctx.statusLabel}
                    </p>
                  ) : null}
                  <h2
                    id={titleId}
                    className="display mt-0.5 text-xl text-ink sm:text-2xl"
                  >
                    Partnership return actions
                  </h2>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    Tax year {ctx.taxYearLabel}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary shrink-0 px-3 py-2 text-sm"
                  onClick={() => setOpen(false)}
                >
                  Close
                </button>
              </div>

              <div className="space-y-1 px-2 py-2 sm:px-3 sm:py-3">
                <ActionButton
                  disabled={pending}
                  onClick={() => {
                    setOpen(false);
                    onOpenReturn();
                  }}
                  title="Open return"
                  blurb="Continue or review the SA800 for this tax year."
                />
                {ctx.returnId ? (
                  <>
                    <ActionButton
                      disabled={pending}
                      onClick={() => {
                        setOpen(false);
                        window.open(
                          `/api/clients/${ctx.clientId}/sa800/${ctx.returnId}/sa800.pdf`,
                          "_blank",
                          "noopener,noreferrer",
                        );
                      }}
                      title="View SA800"
                      blurb="Open the filled partnership return PDF."
                    />
                    <ActionButton
                      disabled={pending}
                      onClick={() => {
                        setOpen(false);
                        window.open(
                          `/api/clients/${ctx.clientId}/sa800/${ctx.returnId}/summary.pdf`,
                          "_blank",
                          "noopener,noreferrer",
                        );
                      }}
                      title="View summary"
                      blurb="Open the practice working-paper summary."
                    />
                  </>
                ) : null}
                <ActionButton
                  disabled={pending}
                  onClick={() => {
                    setOpen(false);
                    start(() => {
                      onDelete();
                    });
                  }}
                  title="Delete tax year"
                  blurb="Remove this tax year draft from the desk."
                  danger
                />
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        className={
          className ??
          "border-l border-sea/30 px-2.5 py-2 text-sea hover:bg-sea/5"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Actions for ${ctx.taxYearLabel}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {label === "▾" ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 12 12"
            aria-hidden
            className="mx-auto"
          >
            <path
              d="M2.5 4.5 6 8l3.5-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          label
        )}
      </button>
      {sheet}
    </>
  );
}

function ActionButton({
  title,
  blurb,
  onClick,
  disabled,
  danger,
}: {
  title: string;
  blurb: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`block w-full rounded-xl border px-3.5 py-3 text-left transition disabled:opacity-50 ${
        danger
          ? "border-line bg-white hover:border-danger/40 hover:bg-danger/5"
          : "border-line bg-white hover:border-sea/50 hover:shadow-md"
      }`}
    >
      <p className={`font-semibold ${danger ? "text-red-700" : "text-ink"}`}>
        {title}
      </p>
      <p className="mt-0.5 text-sm leading-snug text-ink-soft">{blurb}</p>
    </button>
  );
}
