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
  formatSaFilingDue,
  saUrgencyLabel,
} from "@/lib/sa-tax-year";
import { urgencyForDueDate } from "@/lib/filing-due";
import { maskNino, maskUtr } from "@/lib/mask-identifiers";
import {
  SA_DESK_FILTERS,
  matchesSaDeskFilter,
  mergeSaWorkStage,
  saDeskFilterFromStage,
  saDeskFilterLabel,
  type ClientWorkStage,
  type SaDeskFilter,
} from "@/lib/client-work-stage";
import type { PracticeDirector } from "@/server/actions/sa-directors";
import { personKeySlug } from "@/lib/sa-taxpayer";

type SoleTrader = {
  id: string;
  slug: string;
  name: string;
  type: string;
  utr: string | null;
  nino: string | null;
  contactPhone?: string | null;
  address?: string | null;
  filing?: PracticeDirector["filing"];
  workStage?: ClientWorkStage;
  customStatus?: string | null;
  emailCount?: number;
};

type DirectorRow = PracticeDirector & {
  workStage?: ClientWorkStage;
  customStatus?: string | null;
  emailCount?: number;
};

const MAP_OPTIONS = SA_DESK_FILTERS.filter((f) => f.id !== "all").map((f) => ({
  id: f.id,
  label: f.label,
}));

function identifiersLine(nino: string | null | undefined, utr: string | null | undefined) {
  const parts = [
    nino ? `NINO ${maskNino(nino)}` : null,
    utr ? `Personal UTR ${maskUtr(utr)}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "NINO / Personal UTR not set";
}

export function SaDirectorsList({
  directors,
  soleTraders,
  singleUser = false,
  saUnlocked = true,
  externalQuery,
  hideControls = false,
}: {
  directors: DirectorRow[];
  soleTraders: SoleTrader[];
  singleUser?: boolean;
  saUnlocked?: boolean;
  externalQuery?: string;
  hideControls?: boolean;
}) {
  const [internalQuery, setQuery] = useState("");
  const query = externalQuery !== undefined ? externalQuery : internalQuery;
  const [filterId, setFilterId] = useState("all");
  const filterPrefs = useDeskFilterPrefs("sa", [...SA_DESK_FILTERS]);

  const stageOf = (row: {
    workStage?: ClientWorkStage;
    filing?: { status?: string };
  }) => mergeSaWorkStage(row.workStage, row.filing?.status);

  const deskStageOf = (row: {
    workStage?: ClientWorkStage;
    filing?: { status?: string };
  }) => saDeskFilterFromStage(stageOf(row), row.filing?.status);

  const activeMapsTo = resolveFilterMapsTo(
    filterPrefs.prefs,
    filterId,
  ) as SaDeskFilter;

  const customOptions = useMemo(
    () =>
      customStatusOptions(filterPrefs.prefs)
        .filter((o) => !o.hidden)
        .map(({ id, label }) => ({ id, label })),
    [filterPrefs.prefs],
  );

  const customIdOf = (row: { customStatus?: string | null }) =>
    activeCustomStatusId(filterPrefs.prefs, row.customStatus);

  const customLabelOf = (customId: string | null) =>
    customId
      ? (customStatusOptions(filterPrefs.prefs).find((o) => o.id === customId)
          ?.label ?? null)
      : null;

  const filteredDirectors = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qCompact = q.replace(/[\s-]+/g, "");
    return directors.filter((d) => {
      const stage = stageOf(d);
      if (
        !rowMatchesStatusFilter(
          customIdOf(d),
          activeMapsTo,
          () => matchesSaDeskFilter(stage, activeMapsTo, d.filing?.status),
        )
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        d.fullName,
        d.taxpayer?.nino,
        d.taxpayer?.utr,
        d.taxpayer?.phone,
        d.taxpayer?.address,
        d.taxpayer?.email,
        d.taxpayer?.tradingAs,
        ...d.companies.flatMap((c) => [c.companyName, c.companyNumber]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return (
        haystack.includes(q) ||
        (qCompact.length > 0 &&
          haystack.replace(/[\s-]+/g, "").includes(qCompact))
      );
    });
  }, [directors, query, activeMapsTo, filterPrefs.prefs]);

  const filteredSole = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qCompact = q.replace(/[\s-]+/g, "");
    return soleTraders.filter((c) => {
      const stage = stageOf(c);
      if (
        !rowMatchesStatusFilter(
          customIdOf(c),
          activeMapsTo,
          () => matchesSaDeskFilter(stage, activeMapsTo, c.filing?.status),
        )
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        c.name,
        c.utr,
        c.nino,
        c.contactPhone,
        c.address,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return (
        haystack.includes(q) ||
        (qCompact.length > 0 &&
          haystack.replace(/[\s-]+/g, "").includes(qCompact))
      );
    });
  }, [soleTraders, query, activeMapsTo, filterPrefs.prefs]);

  const counts = useMemo(() => {
    const rows = [...directors, ...soleTraders];
    const map: Record<string, number> = { all: rows.length };
    for (const o of customStatusOptions(filterPrefs.prefs)) map[o.id] = 0;
    for (const f of SA_DESK_FILTERS) {
      if (f.id === "all") continue;
      map[f.id] = 0;
    }
    for (const row of rows) {
      const custom = activeCustomStatusId(filterPrefs.prefs, row.customStatus);
      if (custom) {
        map[custom] += 1;
        continue;
      }
      const s = deskStageOf(row);
      map[s] = (map[s] ?? 0) + 1;
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directors, soleTraders, filterPrefs.prefs]);

  const empty =
    filteredDirectors.length === 0 && filteredSole.length === 0;

  return (
    <div className="space-y-4">
      {!singleUser && !hideControls ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              className="input max-w-md"
              placeholder="Search name, NINO, Personal UTR…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <DeskFilterBar
            label="Progress"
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
        </>
      ) : null}

      {empty ? (
        singleUser ? (
          <div data-tour="sa-start-card" className="panel space-y-6 p-6 md:p-8">
            <div>
              <h2 className="display text-2xl text-ink">
                Let’s get your Self Assessment started
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-ink-soft">
                First time filing? No problem — follow these three simple steps
                and we’ll calculate your tax automatically before you submit.
              </p>
            </div>
            <ol className="grid gap-4 sm:grid-cols-3">
              <li className="rounded-xl border border-line bg-white p-4">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sea/10 text-xs font-bold text-sea">
                  1
                </span>
                <p className="mt-3 font-semibold text-ink">
                  Add your personal details
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  Enter your name, National Insurance number, and Personal UTR.
                </p>
              </li>
              <li className="rounded-xl border border-line bg-white p-4">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sea/10 text-xs font-bold text-sea">
                  2
                </span>
                <p className="mt-3 font-semibold text-ink">
                  Enter income &amp; expenses
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  Add employment, self-employment, dividends, or property — or
                  upload your bank statement.
                </p>
              </li>
              <li className="rounded-xl border border-line bg-white p-4">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sea/10 text-xs font-bold text-sea">
                  3
                </span>
                <p className="mt-3 font-semibold text-ink">
                  Review &amp; submit to HMRC
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  Check your instant SA302 tax calculation and file directly
                  with HMRC.
                </p>
              </li>
            </ol>
            <div>
              <PendingLink
                href={saUnlocked ? "/clients/new?desk=sa" : "/pricing#self-assessment"}
                className="btn btn-primary"
                pendingLabel="Opening…"
              >
                {saUnlocked ? "Start my Self Assessment →" : "Upgrade to Start →"}
              </PendingLink>
            </div>
          </div>
        ) : (
          <p className="py-10 text-center text-ink-soft">
            {query.trim() || activeMapsTo !== "all"
              ? "No people match this filter."
              : "No Self Assessment people yet. Add a sole trader client, or open a limited company and fetch Companies House."}
          </p>
        )
      ) : null}

      {filteredDirectors.length > 0 ? (
        <section className="space-y-2">
          <h2 className="display text-2xl text-ink">People</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {filteredDirectors.map((d) => {
              const href = `/self-assessment/${personKeySlug(d.key)}`;
              const submitted =
                d.filing.status === "submitted" ||
                d.filing.status === "accepted";
              const badge = saUrgencyLabel(d.filing.urgency, submitted);
              const deskStage = deskStageOf(d);
              const customId = customIdOf(d);
              const customLabel = customLabelOf(customId);
              const chipKey = customId ?? deskStage;
              const emails = d.emailCount ?? 0;
              const tint = cardTintClass(
                colorForMapsTo(filterPrefs.prefs, chipKey),
              );
              return (
                <div
                  key={d.key}
                  className={`panel panel-interactive client-card relative z-0 flex h-full flex-col p-5 hover:z-10 ${tint}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="display min-w-0 flex-1 text-2xl leading-tight text-ink">
                      <PendingLink
                        href={href}
                        pendingLabel={`Opening ${d.fullName}…`}
                        className="text-ink after:absolute after:inset-0 after:z-[1]"
                      >
                        {d.fullName}
                      </PendingLink>
                    </h2>
                    <DeskStatusButton
                      clientId={d.homeClientId}
                      desk="sa"
                      options={MAP_OPTIONS}
                      value={deskStage}
                      customOptions={customOptions}
                      customStatus={
                        customId && customLabel
                          ? { id: customId, label: customLabel }
                          : null
                      }
                    />
                  </div>

                  <p className="mt-1 text-sm text-ink-soft">
                    SA {d.filing.taxYear} · file by{" "}
                    {formatSaFilingDue({
                      label: d.filing.taxYear,
                      start: "",
                      end: "",
                      filingDue: d.filing.filingDue,
                    })}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span
                      className={chipColorClass(
                        colorForMapsTo(filterPrefs.prefs, chipKey),
                      )}
                    >
                      {customLabel ?? saDeskFilterLabel(deskStage)}
                    </span>
                    {emails > 0 ? (
                      <span className="filing-btn filing-btn--muted">
                        {emails} email{emails === 1 ? "" : "s"}
                      </span>
                    ) : null}
                    {badge ? (
                      <span
                        className={
                          submitted
                            ? "filing-btn filing-btn--tint-green"
                            : d.filing.urgency === "overdue"
                              ? "filing-btn filing-btn--tint-red"
                              : "filing-btn filing-btn--tint-teal"
                        }
                      >
                        {badge}
                      </span>
                    ) : null}
                  </div>

                  <p className="mono mt-auto pt-4 text-xs text-ink-soft">
                    {identifiersLine(d.taxpayer?.nino, d.taxpayer?.utr)}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {filteredSole.length > 0 ? (
        <section className="space-y-2">
          <h2 className="display text-2xl text-ink">
            Sole traders &amp; partners
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {filteredSole.map((c) => {
              const filing = c.filing;
              const submitted =
                filing?.status === "submitted" ||
                filing?.status === "accepted";
              const urgency =
                filing?.urgency ??
                urgencyForDueDate(filing?.filingDue ?? null);
              const badge = filing
                ? saUrgencyLabel(urgency, Boolean(submitted))
                : null;
              const deskStage = deskStageOf(c);
              const customId = customIdOf(c);
              const customLabel = customLabelOf(customId);
              const chipKey = customId ?? deskStage;
              const emails = c.emailCount ?? 0;
              const tint = cardTintClass(
                colorForMapsTo(filterPrefs.prefs, chipKey),
              );
              return (
                <div
                  key={c.id}
                  className={`panel panel-interactive client-card relative z-0 flex h-full flex-col p-5 hover:z-10 ${tint}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="display min-w-0 flex-1 text-2xl leading-tight text-ink">
                      <PendingLink
                        href={`/clients/${c.slug}/self-assessment`}
                        pendingLabel={`Opening ${c.name}…`}
                        className="text-ink after:absolute after:inset-0 after:z-[1]"
                      >
                        {c.name}
                      </PendingLink>
                    </h2>
                    <DeskStatusButton
                      clientId={c.id}
                      desk="sa"
                      options={MAP_OPTIONS}
                      value={deskStage}
                      customOptions={customOptions}
                      customStatus={
                        customId && customLabel
                          ? { id: customId, label: customLabel }
                          : null
                      }
                    />
                  </div>

                  {filing ? (
                    <p className="mt-1 text-sm text-ink-soft">
                      SA {filing.taxYear} · file by{" "}
                      {formatSaFilingDue({
                        label: filing.taxYear,
                        start: "",
                        end: "",
                        filingDue: filing.filingDue,
                      })}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-ink-soft">Self Assessment</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span
                      className={chipColorClass(
                        colorForMapsTo(filterPrefs.prefs, chipKey),
                      )}
                    >
                      {customLabel ?? saDeskFilterLabel(deskStage)}
                    </span>
                    {emails > 0 ? (
                      <span className="filing-btn filing-btn--muted">
                        {emails} email{emails === 1 ? "" : "s"}
                      </span>
                    ) : null}
                    {badge ? (
                      <span
                        className={
                          submitted
                            ? "filing-btn filing-btn--tint-green"
                            : urgency === "overdue"
                              ? "filing-btn filing-btn--tint-red"
                              : "filing-btn filing-btn--tint-teal"
                        }
                      >
                        {badge}
                      </span>
                    ) : null}
                  </div>

                  <p className="mono mt-auto pt-4 text-xs text-ink-soft">
                    {identifiersLine(c.nino, c.utr)}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
