"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  setClientCustomStatus,
  setClientWorkStage,
} from "@/server/actions/desk";
import type { ClientWorkDesk, ClientWorkStage } from "@/lib/client-work-stage";

export type DeskStatusOption = {
  id: string;
  label: string;
};

/** Map desk filter chip → stored workStage (drives cards + logs). */
export function stageFromDeskStatus(
  desk: ClientWorkDesk | "clients",
  statusId: string,
): ClientWorkStage {
  if (desk === "sa") {
    switch (statusId) {
      case "info_received":
        return "bank_statements_received";
      case "return_prepared":
        return "drafted";
      case "reviewed":
        return "completed";
      case "submitted":
      case "complete":
        return "submitted";
      case "info_requested":
      default:
        return "not_started";
    }
  }
  if (desk === "vat") {
    switch (statusId) {
      case "drafted":
        return "drafted";
      case "completed":
        return "completed";
      case "emailed":
        return "sent_for_approval";
      case "submitted":
      case "approved":
        return "submitted";
      default:
        return "not_started";
    }
  }
  if (desk === "ct") {
    switch (statusId) {
      case "drafted":
        return "drafted";
      case "ready":
        return "completed";
      case "submitted":
      case "accepted":
        return "submitted";
      default:
        return "not_started";
    }
  }
  if (desk === "paye") {
    switch (statusId) {
      case "generated":
        return "drafted";
      case "submitted":
        return "submitted";
      default:
        return "not_started";
    }
  }
  // clients / overview — use SA-style prep stages when ids match
  switch (statusId) {
    case "bank_statements_received":
      return "bank_statements_received";
    case "drafted":
    case "in_progress":
      return "drafted";
    case "completed":
      return "completed";
    case "sent_for_approval":
      return "sent_for_approval";
    case "submitted":
      return "submitted";
    default:
      return "not_started";
  }
}

function deskForLog(desk: ClientWorkDesk | "clients"): ClientWorkDesk {
  if (desk === "clients") return "overview";
  return desk;
}

/** Desks that can store a custom status per client. */
function customDeskFor(
  desk: ClientWorkDesk | "clients",
): "sa" | "ct" | "vat" | "paye" | null {
  if (desk === "sa" || desk === "ct" || desk === "vat" || desk === "paye") {
    return desk;
  }
  return null;
}

/**
 * Practice-card Status control — dropdown of that desk's stages plus the
 * practice's custom statuses (e.g. "Lost client").
 * Choosing a custom status stores it on the client; choosing a system stage
 * clears it and writes the work log.
 */
export function DeskStatusButton({
  clientId,
  desk,
  options,
  value,
  customOptions = [],
  customStatus = null,
  className = "",
}: {
  clientId: string;
  desk: ClientWorkDesk | "clients";
  /** System stages (filter chips excluding "all"). */
  options: DeskStatusOption[];
  /** System stage id for this client. */
  value: string;
  /** Practice custom statuses offered in the dropdown. */
  customOptions?: DeskStatusOption[];
  /** The client's current custom status, if any. */
  customStatus?: DeskStatusOption | null;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const currentId = customStatus?.id ?? value;
  const current =
    customStatus?.label ??
    options.find((o) => o.id === value)?.label ??
    options[0]?.label ??
    "Status";
  const customDesk = customDeskFor(desk);
  const allOptions: DeskStatusOption[] = [...options, ...customOptions];

  return (
    <div
      className={`relative z-[2] shrink-0 ${className}`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="rounded-lg border border-sea/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-sea hover:bg-sea/5 disabled:opacity-50"
        disabled={pending || allOptions.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {pending ? "Saving…" : current}
        <span className="ml-1 text-ink-soft" aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute right-0 z-30 mt-1 min-w-[11rem] overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg shadow-ink/10"
        >
          {allOptions.map((opt) => {
            const isCustom = opt.id.startsWith("custom_");
            const selected = opt.id === currentId;
            return (
              <li key={opt.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  className={`block w-full px-3 py-1.5 text-left text-xs font-medium ${
                    selected
                      ? "bg-sea/10 text-sea"
                      : "text-ink hover:bg-sand/60"
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                    if (selected) return;
                    start(async () => {
                      try {
                        if (isCustom) {
                          if (!customDesk) return;
                          await setClientCustomStatus({
                            clientId,
                            desk: customDesk,
                            statusId: opt.id,
                            label: opt.label,
                          });
                        } else {
                          await setClientWorkStage({
                            clientId,
                            stage: stageFromDeskStatus(desk, opt.id),
                            desk: deskForLog(desk),
                            note: `Status → ${opt.label}`,
                          });
                          if (customStatus && customDesk) {
                            await setClientCustomStatus({
                              clientId,
                              desk: customDesk,
                              statusId: null,
                            });
                          }
                        }
                        router.refresh();
                      } catch {
                        /* freeze */
                      }
                    });
                  }}
                >
                  {opt.label}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
