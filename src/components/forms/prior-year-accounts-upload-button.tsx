"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PriorYearComparatives } from "@/lib/accounting-periods";

export const PRIOR_COMPARATIVES_EVENT = "hydratax:prior-comparatives-updated";

export function PriorYearAccountsUploadButton({
  clientId,
  label = "Upload previous year’s accounts",
  className = "btn btn-secondary text-xs",
  onUploaded,
}: {
  clientId: string;
  label?: string;
  className?: string;
  onUploaded?: (summary: {
    fileName: string;
    populatedCount: number;
    note8Count: number;
    comparatives: PriorYearComparatives;
  }) => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch(
        `/api/clients/${encodeURIComponent(clientId)}/prior-year-accounts`,
        {
          method: "POST",
          body: fd,
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        comparatives?: PriorYearComparatives;
        populatedCount?: number;
        note8Count?: number;
      };
      if (data.ok && data.comparatives) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent(PRIOR_COMPARATIVES_EVENT, {
              detail: { clientId, comparatives: data.comparatives },
            }),
          );
        }
        onUploaded?.({
          fileName: file.name,
          populatedCount: data.populatedCount ?? 0,
          note8Count: data.note8Count ?? 0,
          comparatives: data.comparatives,
        });
        router.refresh();
      }
    } catch {
      /* silent on desk */
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.html,.xhtml,.htm,application/pdf,text/html"
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        type="button"
        disabled={busy}
        className={className}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Scanning accounts…" : label}
      </button>
    </>
  );
}
