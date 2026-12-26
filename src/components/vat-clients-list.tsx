"use client";

import { useMemo, useState } from "react";
import { PendingLink } from "@/components/pending-link";
import { DeskFilterBar } from "@/components/desk-filter-bar";
import { DeskStatusButton } from "@/components/desk-status-button";
import { useDeskFilterPrefs } from "@/hooks/use-desk-filter-prefs";
import {
  activeCustomStatusId,
  cardTintClass,
  chipColorClass,
  colorForMapsTo,
  customStatusOptions,
  resolveFilterMapsTo,
  rowMatchesStatusFilter,
} from "@/lib/desk-filter-prefs";
import {
  matchesVatFilter,
  vatStatusLabel,
  type VatClientFilter,
  type VatClientSummary,
} from "@/lib/vat-client-status";
import {
  CLIENT_SEARCH_PLACEHOLDER,
  matchesClientSearch,
  type ClientSearchFields,
} from "@/lib/client-search";

export type VatClientListItem = {
  id: string;
  slug: string;
  name: string;
  type: "sole_trader" | "limited_company" | "partnership";
  vrn: string | null;
  utr?: string | null;
  nino?: string | null;
  contactPhone?: string | null;
  search?: ClientSearchFields;
  vat: VatClientSummary;
  /** Practice custom status id (e.g. "Lost client"), if assigned on this desk. */
  customStatus?: string | null;
};

const FILTER_DEFAULTS = [
  { id: "all", label: "All" },
  { id: "drafted", label: "Drafted" },
  { id: "emailed", label: "Emailed to client" },
  { id: "completed", label: "Completed" },
  { id: "submitted", label: "Submitted" },
  { id: "approved", label: "Approved" },
] as const;

const MAP_OPTIONS = FILTER_DEFAULTS.filter((f) => f.id !== "all").map((f) => ({
  id: f.id,
  label: f.label,
}));

function matchesSearch(client: VatClientListItem, query: string): boolean {
  return matchesClientSearch(query, {
    name: client.name,
    utr: client.utr,
    nino: client.nino,
    phone: client.contactPhone,
    dateOfBirths: client.search?.dateOfBirths,
    utrs: client.search?.utrs,
    ninos: client.search?.ninos,
    phones: client.search?.phones,
    extra: [client.vrn, client.slug, ...(client.search?.extra ?? [])],
  });
}

export function VatClientsList({
  clients,
}: {
  clients: VatClientListItem[];
}) {
  const [filterId, setFilterId] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const filterPrefs = useDeskFilterPrefs("vat", [...FILTER_DEFAULTS]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {
      all: clients.length,
      drafted: 0,
      emailed: 0,
      completed: 0,
      submitted: 0,
      approved: 0,
    };
    for (const o of customStatusOptions(filterPrefs.prefs)) c[o.id] = 0;
    for (const row of clients) {
      const custom = activeCustomStatusId(filterPrefs.prefs, row.customStatus);
      if (custom) {
        c[custom] += 1;
        continue;
      }
      const s = row.vat.status;
      if (s !== "not_started" && s in c) c[s] += 1;
    }
    return c;
  }, [clients, filterPrefs.prefs]);

  const activeMapsTo = resolveFilterMapsTo(filterPrefs.prefs, filterId);
  const customOptions = useMemo(
    () =>
      customStatusOptions(filterPrefs.prefs)
        .filter((o) => !o.hidden)
        .map(({ id, label }) => ({ id, label })),
    [filterPrefs.prefs],
  );

  const visible = useMemo(
    () =>
      clients.filter(
        (row) =>
          rowMatchesStatusFilter(
            activeCustomStatusId(filterPrefs.prefs, row.customStatus),
            activeMapsTo,
            () => matchesVatFilter(row.vat, activeMapsTo as VatClientFilter),
          ) && matchesSearch(row, searchQuery),
      ),
    [clients, activeMapsTo, searchQuery, filterPrefs.prefs],
  );

  const searchTrimmed = searchQuery.trim();

  return (
    <div className="space-y-4">
      <label className="sr-only" htmlFor="vat-clients-search">
        Search VAT clients
      </label>
      <input
        id="vat-clients-search"
        type="search"
        className="input max-w-md"
        placeholder={CLIENT_SEARCH_PLACEHOLDER}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
      />

      <DeskFilterBar
        label="VAT filters"
        prefs={filterPrefs.prefs}
        selectedId={filterId}
        counts={counts}
        onSelect={setFilterId}
        onSetColor={filterPrefs.setColor}
        onSetLabel={filterPrefs.setLabel}
        onHide={filterPrefs.hideFilter}
        onShow={filterPrefs.showFilter}
        onDelete={filterPrefs.deleteFilter}
        onAdd={filterPrefs.addFilter}
      />

      <div className="grid gap-3 md:grid-cols-2">
        {visible.length === 0 && (
          <p className="col-span-full py-10 text-center text-ink-soft">
            {searchTrimmed
              ? `No clients match “${searchTrimmed}”.`
              : "No clients match this filter."}
          </p>
        )}
        {visible.map((c) => {
          const { vat } = c;
          const customId = activeCustomStatusId(filterPrefs.prefs, c.customStatus);
          const customLabel = customId
            ? customStatusOptions(filterPrefs.prefs).find((o) => o.id === customId)?.label ?? null
            : null;
          const statusKey =
            customId ?? (vat.status === "not_started" ? "all" : vat.status);
          const tint = cardTintClass(
            colorForMapsTo(filterPrefs.prefs, statusKey),
          );
          return (
            <div
              key={c.id}
              className={`panel panel-interactive client-card relative z-0 flex h-full flex-col p-5 hover:z-10 ${tint}`}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="display min-w-0 flex-1 text-2xl leading-tight text-ink">
                  <PendingLink
                    href={`/clients/${c.slug}/vat`}
                    className="text-ink after:absolute after:inset-0 after:z-[1]"
                    pendingLabel="Opening VAT…"
                  >
                    {c.name}
                  </PendingLink>
                </h2>
                <DeskStatusButton
                  clientId={c.id}
                  desk="vat"
                  options={MAP_OPTIONS}
                  value={
                    vat.status === "not_started" ? "drafted" : vat.status
                  }
                  customOptions={customOptions}
                  customStatus={
                    customId && customLabel
                      ? { id: customId, label: customLabel }
                      : null
                  }
                />
              </div>

              <p className="mt-1 text-sm text-ink-soft">
                {vat.periodLabel}
                {c.type === "limited_company" ? " · Limited company" : ""}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span
                  className={chipColorClass(
                    colorForMapsTo(filterPrefs.prefs, statusKey),
                  )}
                >
                  {customLabel ?? vatStatusLabel(vat.status)}
                </span>
                {vat.nextDueLabel ? (
                  <span className="filing-btn filing-btn--muted">
                    Due {vat.nextDueLabel}
                  </span>
                ) : null}
              </div>

              <p className="mt-3 text-sm text-ink">
                {vat.nextDueLabel ? (
                  <>
                    Next quarter due{" "}
                    <span className="paye-digits font-semibold">
                      {vat.nextDueLabel}
                    </span>
                  </>
                ) : (
                  <span className="text-ink-soft">No due date yet</span>
                )}
              </p>

              <p className="mono mt-auto pt-4 text-xs text-ink-soft">
                {c.vrn ? `VRN ${c.vrn}` : "No VRN yet"}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
