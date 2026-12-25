"use server";

import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { listClients, getClient } from "@/server/actions/clients";
import {
  listSaTaxpayers,
  upsertSaTaxpayer,
} from "@/server/actions/sa-taxpayers";
import {
  emptyCompanyIncome,
  type SaCompanyIncome,
  type SaOtherIncome,
  type SaOtherIncomeKind,
} from "@/lib/sa-income";
import {
  displayPersonName,
  mergeTaxpayerRoles,
  normalizePersonName,
  personKeyFromParam,
  roleFromCompanyLinks,
  type SaTaxpayer,
  type SaTaxpayerRole,
} from "@/lib/sa-taxpayer";
import { clientSlugFor } from "@/lib/client-slug";
import { revalidatePath } from "next/cache";
import type { FilingUrgency } from "@/lib/filing-due";
import {
  filingSaTaxYear,
  saFilingUrgency,
} from "@/lib/sa-tax-year";

export type PracticeDirectorCompany = {
  clientId: string;
  slug: string;
  companyName: string;
  companyNumber: string;
  role: SaTaxpayerRole;
  appointedOn: string | null;
};

export type PracticeDirectorFiling = {
  taxYear: string;
  filingDue: string;
  status: "none" | "draft" | "submitted" | "accepted";
  urgency: FilingUrgency;
};

export type PracticeDirector = {
  key: string;
  fullName: string;
  companies: PracticeDirectorCompany[];
  /** Companies where this person is a director (incl. director & shareholder) */
  directorOf: number;
  /** Companies where this person is a shareholder (incl. director & shareholder) */
  shareholderOf: number;
  /** Best taxpayer record if already saved on a desk */
  taxpayer: SaTaxpayer | null;
  homeClientId: string;
  homeSlug: string;
  /** Latest SA filing year status (for card colour) */
  filing: PracticeDirectorFiling;
};

function preferDisplayName(current: string, incoming: string): string {
  const a = displayPersonName(current);
  const b = displayPersonName(incoming);
  // Prefer names that are not ALL CAPS surname-first style
  const score = (n: string, raw: string) =>
    (raw.includes(",") ? 0 : 2) + (n.split(" ").length >= 2 ? 1 : 0);
  return score(b, incoming) >= score(a, current) ? b : a;
}

function normIdVal(v?: string | null): string {
  return (v ?? "").replace(/\s+/g, "").toUpperCase();
}

function taxpayerRichnessScore(
  t: SaTaxpayer | null,
  client: Awaited<ReturnType<typeof listClients>>[number],
): number {
  if (!t) return 0;
  let s = 1;
  if (normIdVal(t.nino)) s += 25;
  if (normIdVal(t.utr)) s += 25;
  if (t.dateOfBirth?.trim()) s += 10;
  if (t.email?.trim()) s += 6;
  if (t.phone?.trim()) s += 4;
  if (t.address?.trim()) s += 5;
  if (t.occupation?.trim()) s += 2;
  if (t.tradingAs?.trim()) s += 3;
  const hasCompanyMoney = (t.companyIncomes ?? []).some(
    (c) =>
      (c.payePay ?? 0) > 0 ||
      (c.dividends ?? 0) > 0 ||
      (c.subcontractorGross ?? 0) > 0,
  );
  if (hasCompanyMoney) s += 15;
  const hasOtherMoney = (t.otherIncomes ?? []).some(
    (o) => (o.amount ?? 0) > 0 || (o.expenses ?? 0) > 0,
  );
  if (hasOtherMoney) s += 15;
  const savedReturns = (client.deskProfile?.sa100Returns ?? []) as Array<{
    taxpayerId?: string | null;
    status?: string;
  }>;
  for (const r of savedReturns) {
    if (r.taxpayerId === t.id || !r.taxpayerId) {
      s +=
        r.status === "submitted" || r.status === "accepted" ? 120 : 50;
    }
  }
  return s;
}

function mergeMissingTaxpayerFields(
  primary: SaTaxpayer,
  other: SaTaxpayer,
): SaTaxpayer {
  return {
    ...primary,
    nino: primary.nino?.trim() || other.nino || "",
    utr: primary.utr?.trim() || other.utr || "",
    dateOfBirth: primary.dateOfBirth?.trim() || other.dateOfBirth || "",
    email: primary.email?.trim() || other.email || "",
    phone: primary.phone?.trim() || other.phone || "",
    address: primary.address?.trim() || other.address || "",
    occupation: primary.occupation?.trim() || other.occupation || "",
    tradingAs: primary.tradingAs?.trim() || other.tradingAs || "",
  };
}

function withRoleCounts(row: PracticeDirector): PracticeDirector {
  let directorOf = 0;
  let shareholderOf = 0;
  for (const c of row.companies) {
    if (c.role === "director" || c.role === "director_shareholder") {
      directorOf += 1;
    }
    if (c.role === "shareholder" || c.role === "director_shareholder") {
      shareholderOf += 1;
    }
  }
  return { ...row, directorOf, shareholderOf };
}

type LiveSaSubmitReceipt = {
  clientId: string;
  taxYear: string;
  taxpayerId: string | null;
  entityId: string | null;
  correlationId: string | null;
  submittedAt: string;
  attachedSupplements: string[];
};

async function loadLiveSaSubmitReceipts(
  clientIds: string[],
): Promise<LiveSaSubmitReceipt[]> {
  if (clientIds.length === 0) return [];
  const { isSupabaseConfigured } = await import("@/lib/env");
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? (await import("@/lib/supabase")).getSupabaseAdmin()
      : await (await import("@/lib/supabase/server")).createClient();
    const { data, error } = await supabase
      .from("audit_events")
      .select(
        "id, client_id, action, entity_id, hmrc_correlation_id, detail, created_at",
      )
      .in("client_id", clientIds)
      .in("action", ["sa100.submit", "hmrc.sa100.submit"])
      .order("created_at", { ascending: false })
      .limit(100);
    if (error || !data) return [];

    // Extract HMRC CorrelationIDs from hmrc.sa100.submit SuccessResponse envelopes
    const corrByClientYear = new Map<string, string>();
    for (const row of data) {
      if (row.action !== "hmrc.sa100.submit") continue;
      const d = (row.detail ?? {}) as Record<string, unknown>;
      if (d.gatewayTest === true || d.qualifier !== "response") continue;
      const ty = typeof d.taxYear === "string" ? d.taxYear : "";
      const snippet =
        typeof d.responseSnippet === "string" ? d.responseSnippet : "";
      const corrMatch = snippet.match(/<CorrelationID>([^<]+)<\/CorrelationID>/i);
      const corr =
        (row.hmrc_correlation_id as string | null) ||
        corrMatch?.[1]?.trim() ||
        null;
      if (row.client_id && ty && corr && !corrByClientYear.has(`${row.client_id}:${ty}`)) {
        corrByClientYear.set(`${row.client_id}:${ty}`, corr);
      }
    }

    const out: LiveSaSubmitReceipt[] = [];
    for (const row of data) {
      if (row.action !== "sa100.submit") continue;
      const d = (row.detail ?? {}) as Record<string, unknown>;
      if (d.demo === true) continue;
      const taxYear = typeof d.taxYear === "string" ? d.taxYear : "";
      if (!row.client_id || !taxYear) continue;
      const corr =
        (row.hmrc_correlation_id as string | null) ||
        corrByClientYear.get(`${row.client_id}:${taxYear}`) ||
        null;
      out.push({
        clientId: row.client_id as string,
        taxYear,
        taxpayerId: typeof d.taxpayerId === "string" ? d.taxpayerId : null,
        entityId: (row.entity_id as string | null) ?? null,
        correlationId: corr,
        submittedAt: String(row.created_at),
        attachedSupplements: Array.isArray(d.attachedSupplements)
          ? d.attachedSupplements.filter((x): x is string => typeof x === "string")
          : [],
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Load a person's complete, unified Self Assessment history across ALL linked
 * company records, matching sole-trader/individual client records, all of their
 * taxpayer IDs, uploaded SA100/SA302 PDFs, and immutable HMRC live submission
 * receipts from audit_events.
 */
export async function loadPersonUnifiedSaRecords(input: {
  personKey: string;
  fullName: string;
  primaryClientId: string;
  primaryTaxpayerId?: string | null;
  linkedCompanyClientIds?: string[];
  nino?: string | null;
  utr?: string | null;
}) {
  await requireSession();
  const { listSa100Returns, listSaFiledDocuments } = await import(
    "@/server/actions/sa100"
  );
  const { sa100DraftSchema } = await import("@/lib/sa100/schema");
  const { calculateSa302 } = await import("@/lib/sa100/calculate");

  const clients = await listClients();
  const normNino = normIdVal(input.nino);
  const normUtr = normIdVal(input.utr);
  const targetKey = normalizePersonName(input.personKey || input.fullName);

  const linkedIds = new Set<string>([
    input.primaryClientId,
    ...(input.linkedCompanyClientIds ?? []),
  ]);
  const knownTaxpayerIds = new Set<string>();
  if (input.primaryTaxpayerId) knownTaxpayerIds.add(input.primaryTaxpayerId);
  const directPersonalClientIds = new Set<string>();

  for (const c of clients) {
    const cNameKey = normalizePersonName(c.name);
    const cNino = normIdVal(c.nino);
    const cUtr = normIdVal(c.utr);
    const taxpayers = c.deskProfile?.saTaxpayers ?? [];

    const matchingTaxpayers = taxpayers.filter((t) => {
      if (t.id === input.primaryTaxpayerId) return true;
      if (targetKey && normalizePersonName(t.fullName) === targetKey) return true;
      if (normNino && normIdVal(t.nino) === normNino) return true;
      if (normUtr && normIdVal(t.utr) === normUtr) return true;
      return false;
    });

    const isMatchingPersonalClient =
      c.type !== "limited_company" &&
      ((targetKey && cNameKey === targetKey) ||
        (normNino && cNino === normNino) ||
        (normUtr && cUtr === normUtr));

    if (
      linkedIds.has(c.id) ||
      matchingTaxpayers.length > 0 ||
      isMatchingPersonalClient
    ) {
      linkedIds.add(c.id);
      for (const t of matchingTaxpayers) knownTaxpayerIds.add(t.id);
      if (isMatchingPersonalClient) {
        directPersonalClientIds.add(c.id);
        knownTaxpayerIds.add(`client-${c.id}`);
      }
    }
  }

  const allClientIds = Array.from(linkedIds);
  const knownTpArr = Array.from(knownTaxpayerIds);

  const [returnsByClient, docsByClient, liveReceipts] = await Promise.all([
    Promise.all(allClientIds.map((cid) => listSa100Returns(cid).catch(() => []))),
    Promise.all(
      allClientIds.map((cid) =>
        listSaFiledDocuments(
          cid,
          null,
          knownTpArr.length > 0 ? knownTpArr : undefined,
        ).catch(() => []),
      ),
    ),
    loadLiveSaSubmitReceipts(allClientIds),
  ]);

  // Dedupe filed PDFs across all linked clients
  type FiledDoc = Awaited<ReturnType<typeof listSaFiledDocuments>>[number];
  const filedDocById = new Map<string, FiledDoc>();
  for (const list of docsByClient) {
    for (const d of list) {
      if (!filedDocById.has(d.id)) filedDocById.set(d.id, d);
    }
  }
  const filedDocs = Array.from(filedDocById.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  // Merge SA100 returns across all linked clients for this person
  type StoredRet = Awaited<ReturnType<typeof listSa100Returns>>[number];
  const rawMatches: StoredRet[] = [];
  for (const list of returnsByClient) {
    for (const r of list) {
      const rNino = normIdVal(r.draft?.nino);
      const rUtr = normIdVal(r.draft?.utr);
      const belongs =
        (r.taxpayerId != null && knownTaxpayerIds.has(r.taxpayerId)) ||
        (normNino.length > 0 && rNino === normNino) ||
        (normUtr.length > 0 && rUtr === normUtr) ||
        ((r.clientId === input.primaryClientId ||
          directPersonalClientIds.has(r.clientId)) &&
          !r.taxpayerId);
      if (belongs) rawMatches.push(r);
    }
  }

  // Reconstruct locked HMRC-submitted AR 0 receipts from immutable audit_events
  // whenever a real HMRC production filing is missing from desk_profile.sa100Returns.
  for (const rcpt of liveReceipts) {
    const belongs =
      (rcpt.taxpayerId != null && knownTaxpayerIds.has(rcpt.taxpayerId)) ||
      rcpt.clientId === input.primaryClientId ||
      directPersonalClientIds.has(rcpt.clientId);
    if (!belongs) continue;
    const alreadyHasSubmitted = rawMatches.some(
      (r) =>
        r.taxYear === rcpt.taxYear &&
        (Number(r.amendmentIndex) || 0) === 0 &&
        (r.status === "submitted" || r.status === "accepted"),
    );
    if (alreadyHasSubmitted) continue;
    const baseDraft = sa100DraftSchema.parse({
      taxYear: rcpt.taxYear,
      utr: input.utr ?? "",
      nino: input.nino ?? "",
    });
    rawMatches.push({
      id: `hmrc-receipt-${rcpt.entityId || `${rcpt.clientId}-${rcpt.taxYear}`}`,
      clientId: rcpt.clientId,
      taxpayerId: rcpt.taxpayerId ?? input.primaryTaxpayerId ?? null,
      taxYear: rcpt.taxYear,
      draft: baseDraft,
      calculation: calculateSa302(baseDraft),
      attachedSupplements: rcpt.attachedSupplements,
      status: "submitted",
      amendmentIndex: 0,
      amendmentOfId: null,
      locked: true,
      submittedAt: rcpt.submittedAt,
      hmrcCorrelationId: rcpt.correlationId ?? undefined,
      createdAt: rcpt.submittedAt,
      updatedAt: rcpt.submittedAt,
    });
  }

  // Dedupe returns cleanly:
  // If a tax year has BOTH a locked HMRC-submitted AR 0 AND a separate draft
  // stored as AR 0 on a sibling client (e.g. sole trader vs company), keep the
  // locked HMRC submission as AR 0 and surface the draft cleanly without losing either.
  const byRev = new Map<string, StoredRet>();
  const rank = (s: StoredRet["status"]) =>
    s === "accepted" ? 3 : s === "submitted" ? 2 : 1;

  // First pass: place submitted/accepted rows
  for (const r of rawMatches) {
    if (r.status !== "submitted" && r.status !== "accepted") continue;
    const ar = Number(r.amendmentIndex) || 0;
    const key = `${r.taxYear}:AR${ar}`;
    const prev = byRev.get(key);
    if (
      !prev ||
      rank(r.status) > rank(prev.status) ||
      (rank(r.status) === rank(prev.status) &&
        r.updatedAt.localeCompare(prev.updatedAt) > 0)
    ) {
      byRev.set(key, r);
    }
  }
  // Second pass: place drafts (without overwriting submitted AR 0)
  for (const r of rawMatches) {
    if (r.status === "submitted" || r.status === "accepted") continue;
    const ar = Number(r.amendmentIndex) || 0;
    const key = `${r.taxYear}:AR${ar}`;
    const prev = byRev.get(key);
    if (!prev) {
      byRev.set(key, r);
    } else if (prev.status === "draft") {
      if (r.updatedAt.localeCompare(prev.updatedAt) > 0) {
        byRev.set(key, r);
      }
    } else {
      // A locked submitted AR 0 exists AND a separate draft exists on a sibling client.
      // Keep the draft visible as the next available AR slot (never overwrite the HMRC submission).
      let slot = Math.max(1, ar);
      while (slot <= 5 && byRev.has(`${r.taxYear}:AR${slot}`)) slot += 1;
      if (slot <= 5) {
        byRev.set(`${r.taxYear}:AR${slot}`, { ...r, amendmentIndex: slot });
      }
    }
  }

  return {
    returns: Array.from(byRev.values()),
    filedDocs,
    linkedClientIds: allClientIds,
    knownTaxpayerIds: knownTpArr,
  };
}

/** All directors / PSCs across the practice — one card per person. */
export async function listPracticeDirectors(): Promise<PracticeDirector[]> {
  await requireSession();
  const clients = await listClients();
  const peers = clients.map((c) => ({ id: c.id, name: c.name }));
  const byKey = new Map<string, PracticeDirector>();
  const homeScoreByKey = new Map<string, number>();

  for (const client of clients) {
    if (client.type !== "limited_company") continue;
    const slug = clientSlugFor(client, peers);
    const ch = client.companiesHouse;
    const taxpayers = client.deskProfile?.saTaxpayers ?? [];

    const adoptBetterTaxpayer = (
      key: string,
      row: PracticeDirector,
      candidate: SaTaxpayer | null,
    ) => {
      if (!candidate) return;
      const candScore = taxpayerRichnessScore(candidate, client);
      const curScore = homeScoreByKey.get(key) ?? -1;
      if (!row.taxpayer || candScore > curScore) {
        row.taxpayer = row.taxpayer
          ? mergeMissingTaxpayerFields(candidate, row.taxpayer)
          : candidate;
        row.homeClientId = client.id;
        row.homeSlug = slug;
        homeScoreByKey.set(key, candScore);
        row.fullName = preferDisplayName(row.fullName, candidate.fullName);
      } else {
        row.taxpayer = mergeMissingTaxpayerFields(row.taxpayer, candidate);
      }
    };

    const push = (
      fullName: string,
      role: SaTaxpayerRole,
      appointedOn: string | null,
    ) => {
      const name = fullName.trim();
      if (!name) return;
      const key = normalizePersonName(name);
      if (!key) return;
      const match =
        taxpayers.find((t) => normalizePersonName(t.fullName) === key) ?? null;
      let row = byKey.get(key);
      if (!row) {
        row = {
          key,
          fullName: displayPersonName(match?.fullName || name),
          companies: [],
          directorOf: 0,
          shareholderOf: 0,
          taxpayer: match,
          homeClientId: client.id,
          homeSlug: slug,
          filing: {
            taxYear: "",
            filingDue: "",
            status: "none",
            urgency: "unknown",
          },
        };
        byKey.set(key, row);
        if (match) {
          homeScoreByKey.set(key, taxpayerRichnessScore(match, client));
        }
      } else {
        row.fullName = preferDisplayName(row.fullName, name);
        adoptBetterTaxpayer(key, row, match);
      }

      const existing = row.companies.find((c) => c.clientId === client.id);
      if (existing) {
        existing.role = mergeTaxpayerRoles(existing.role, role);
        if (!existing.appointedOn && appointedOn) {
          existing.appointedOn = appointedOn;
        }
      } else {
        row.companies.push({
          clientId: client.id,
          slug,
          companyName: client.name,
          companyNumber: client.companyNumber ?? "",
          role,
          appointedOn,
        });
      }
    };

    for (const d of ch?.directors ?? []) {
      if (d.resignedOn) continue;
      push(d.name, "director", d.appointedOn);
    }
    for (const p of ch?.pscs ?? []) {
      if (p.ceasedOn || !p.name) continue;
      push(p.name, "shareholder", p.notifiedOn);
    }
    // Match saved taxpayers by name only — do NOT let a person-level role
    // (or a wrongly stored director_shareholder) invent a company office.
    for (const t of taxpayers) {
      const key = normalizePersonName(t.fullName);
      if (!key) continue;
      const row = byKey.get(key);
      if (row) {
        adoptBetterTaxpayer(key, row, t);
        continue;
      }
      // Taxpayer with no CH officer/PSC hit on this company — keep as manual link.
      const companyRole: SaTaxpayerRole =
        t.role === "director" ||
        t.role === "shareholder" ||
        t.role === "director_shareholder"
          ? t.role
          : "other";
      if (
        companyRole === "director" ||
        companyRole === "shareholder" ||
        companyRole === "director_shareholder"
      ) {
        push(t.fullName, companyRole, t.appointedOn ?? null);
      }
    }
  }

  const filingYear = filingSaTaxYear();
  const rows = [...byKey.values()].map(withRoleCounts);

  // Batch-check live HMRC SA100 submit receipts once across all practice clients
  const allClientIds = clients.map((c) => c.id);
  const liveReceipts = await loadLiveSaSubmitReceipts(allClientIds);

  // Also check returns across ALL linked companies + matching sole-trader clients
  const { listSa100Returns } = await import("@/server/actions/sa100");
  const returnsCache = new Map<
    string,
    Awaited<ReturnType<typeof listSa100Returns>>
  >();
  async function getReturnsForClient(cid: string) {
    let cached = returnsCache.get(cid);
    if (!cached) {
      cached = await listSa100Returns(cid).catch(() => []);
      returnsCache.set(cid, cached);
    }
    return cached;
  }

  await Promise.all(
    rows.map(async (row) => {
      const normNino = normIdVal(row.taxpayer?.nino);
      const normUtr = normIdVal(row.taxpayer?.utr);
      const candidateClientIds = new Set<string>([
        row.homeClientId,
        ...row.companies.map((c) => c.clientId),
      ]);
      const knownTpIds = new Set<string>();
      if (row.taxpayer?.id) knownTpIds.add(row.taxpayer.id);

      for (const c of clients) {
        const tps = c.deskProfile?.saTaxpayers ?? [];
        for (const t of tps) {
          if (
            normalizePersonName(t.fullName) === row.key ||
            (normNino && normIdVal(t.nino) === normNino) ||
            (normUtr && normIdVal(t.utr) === normUtr)
          ) {
            knownTpIds.add(t.id);
            candidateClientIds.add(c.id);
          }
        }
        if (
          c.type !== "limited_company" &&
          (normalizePersonName(c.name) === row.key ||
            (normNino && normIdVal(c.nino) === normNino) ||
            (normUtr && normIdVal(c.utr) === normUtr))
        ) {
          candidateClientIds.add(c.id);
          knownTpIds.add(`client-${c.id}`);
        }
      }

      const lists = await Promise.all(
        Array.from(candidateClientIds).map((cid) => getReturnsForClient(cid)),
      );
      let bestStatus: PracticeDirectorFiling["status"] = "none";
      const rank = (s: PracticeDirectorFiling["status"]) =>
        s === "accepted" ? 3 : s === "submitted" ? 2 : s === "draft" ? 1 : 0;

      for (const list of lists) {
        for (const r of list) {
          if (r.taxYear !== filingYear.label) continue;
          const rNino = normIdVal(r.draft?.nino);
          const rUtr = normIdVal(r.draft?.utr);
          const belongs =
            (r.taxpayerId != null && knownTpIds.has(r.taxpayerId)) ||
            (normNino.length > 0 && rNino === normNino) ||
            (normUtr.length > 0 && rUtr === normUtr) ||
            (r.clientId === row.homeClientId && !r.taxpayerId);
          if (!belongs) continue;
          const st: PracticeDirectorFiling["status"] =
            r.status === "accepted"
              ? "accepted"
              : r.status === "submitted"
                ? "submitted"
                : "draft";
          if (rank(st) > rank(bestStatus)) bestStatus = st;
        }
      }
      // Also check immutable HMRC live submission receipts
      for (const rcpt of liveReceipts) {
        if (rcpt.taxYear !== filingYear.label) continue;
        if (!candidateClientIds.has(rcpt.clientId)) continue;
        if (rcpt.taxpayerId && !knownTpIds.has(rcpt.taxpayerId)) continue;
        if (rank("submitted") > rank(bestStatus)) bestStatus = "submitted";
      }

      row.filing = {
        taxYear: filingYear.label,
        filingDue: filingYear.filingDue,
        status: bestStatus,
        urgency: saFilingUrgency(filingYear, bestStatus),
      };
    }),
  );

  return rows.sort((a, b) => a.fullName.localeCompare(b.fullName, "en-GB"));
}

/** Companies this person appears on (practice-wide), with income rows merged. */
export async function getDirectorWorkspace(input: {
  homeClientId: string;
  personKey: string;
}) {
  const directors = await listPracticeDirectors();
  const want = personKeyFromParam(input.personKey) || input.personKey;
  const person =
    directors.find((d) => d.key === want) ??
    directors.find((d) => personKeyFromParam(d.key) === want) ??
    directors.find(
      (d) => normalizePersonName(d.fullName) === normalizePersonName(want),
    );
  if (!person) throw new Error("Director not found in practice");

  let taxpayer =
    (await listSaTaxpayers(person.homeClientId)).find(
      (t) => normalizePersonName(t.fullName) === person.key,
    ) ?? null;

  const personRole = roleFromCompanyLinks({
    directorOf: person.directorOf,
    shareholderOf: person.shareholderOf,
  });

  // Ensure a taxpayer exists and company income stubs for every company.
  if (!taxpayer) {
    taxpayer = await upsertSaTaxpayer({
      clientId: person.homeClientId,
      fullName: person.fullName,
      role: personRole,
      nino: "",
      utr: "",
      dateOfBirth: "",
      email: "",
      phone: "",
      address: "",
      occupation: "",
      tradingAs: "",
    });
  } else if (
    (personRole === "director" ||
      personRole === "shareholder" ||
      personRole === "director_shareholder") &&
    taxpayer.role !== personRole &&
    (taxpayer.role === "director" ||
      taxpayer.role === "shareholder" ||
      taxpayer.role === "director_shareholder" ||
      taxpayer.role === "other")
  ) {
    // Correct wrongly stored director_shareholder when CH says shareholder-only.
    taxpayer = await upsertSaTaxpayer({
      clientId: person.homeClientId,
      id: taxpayer.id,
      fullName: taxpayer.fullName,
      role: personRole,
      nino: taxpayer.nino,
      utr: taxpayer.utr,
      dateOfBirth: taxpayer.dateOfBirth,
      email: taxpayer.email,
      phone: taxpayer.phone,
      address: taxpayer.address,
      occupation: taxpayer.occupation ?? "",
      tradingAs: taxpayer.tradingAs ?? "",
      appointedOn: taxpayer.appointedOn ?? null,
      shareholdingNote: taxpayer.shareholdingNote ?? "",
    });
  }

  // Dedupe any historic duplicate company income rows for the same client.
  const seenClient = new Set<string>();
  const existing = [...(taxpayer.companyIncomes ?? [])].filter((row) => {
    if (!row.clientId || seenClient.has(row.clientId)) return false;
    seenClient.add(row.clientId);
    return true;
  });
  let changed = existing.length !== (taxpayer.companyIncomes ?? []).length;

  // Dedupe identical other-income lines (same kind + label + zero amounts).
  const otherRaw = [...(taxpayer.otherIncomes ?? [])];
  const otherSeen = new Set<string>();
  const dedupedOthers = otherRaw.filter((o) => {
    const blank =
      !o.amount &&
      !o.expenses &&
      !(o.otherBusinessIncome ?? 0) &&
      !o.taxTakenOff;
    const key = blank
      ? `${o.kind}|${(o.label || "").toLowerCase()}|blank`
      : o.id;
    if (otherSeen.has(key)) return false;
    otherSeen.add(key);
    return true;
  });
  if (dedupedOthers.length !== otherRaw.length) changed = true;

  for (const c of person.companies) {
    const mappedRole =
      c.role === "shareholder"
        ? ("shareholder" as const)
        : c.role === "director_shareholder"
          ? ("director_shareholder" as const)
          : ("director" as const);
    const hit = existing.find((e) => e.clientId === c.clientId);
    if (hit) {
      if (hit.role !== mappedRole) {
        hit.role = mappedRole;
        changed = true;
      }
      if (!hit.companyName && c.companyName) {
        hit.companyName = c.companyName;
        changed = true;
      }
      if (!hit.payeRef) {
        const companyClient = await getClient(c.clientId);
        if (companyClient.payeRef) {
          hit.payeRef = companyClient.payeRef;
          changed = true;
        }
      }
      continue;
    }
    const companyClient = await getClient(c.clientId);
    existing.push(
      emptyCompanyIncome({
        clientId: c.clientId,
        companyName: c.companyName,
        companyNumber: c.companyNumber || companyClient.companyNumber || "",
        role: mappedRole,
        payeRef: companyClient.payeRef ?? "",
      }),
    );
    changed = true;
  }
  // Quiet persist only — this runs during Server Component render, so never
  // revalidatePath or push into SA100 (that belongs to explicit income saves).
  const { syncWriteTaxpayer } = await import("@/server/actions/sa-taxpayers");
  if (changed) {
    taxpayer = await syncWriteTaxpayer(
      person.homeClientId,
      {
        ...taxpayer,
        companyIncomes: existing,
        otherIncomes: dedupedOthers,
      },
      { revalidate: false },
    );
  }

  // Pull PAYE YTD onto company cards when NINO + DOB + address all match.
  try {
    const { pullPayeIntoCompanyIncomes } = await import(
      "@/server/sa/pull-paye-into-company"
    );
    const { currentSaTaxYear } = await import("@/lib/sa-tax-year");
    const payeYear = currentSaTaxYear().label;
    const pulled = await pullPayeIntoCompanyIncomes({
      taxpayer,
      companyIncomes: taxpayer.companyIncomes ?? existing,
      taxYear: payeYear,
    });
    if (pulled.changed) {
      taxpayer = await syncWriteTaxpayer(
        person.homeClientId,
        {
          ...taxpayer,
          companyIncomes: pulled.companyIncomes,
          otherIncomes: taxpayer.otherIncomes ?? dedupedOthers,
        },
        { revalidate: false },
      );
    } else {
      taxpayer = {
        ...taxpayer,
        companyIncomes: pulled.companyIncomes,
      };
    }
  } catch {
    /* PAYE pull is best-effort — desk still opens without it */
  }

  return { person, taxpayer };
}

/** Refresh company employment figures from PAYE for the active tax year. */
export async function refreshCompanyPayeFromPayroll(input: {
  clientId: string;
  taxpayerId: string;
  taxYear?: string;
}) {
  await requireSession();
  const client = await getClient(input.clientId);
  const taxpayer = (client.deskProfile?.saTaxpayers ?? []).find(
    (t) => t.id === input.taxpayerId,
  );
  if (!taxpayer) throw new Error("Taxpayer not found");

  const { pullPayeIntoCompanyIncomes } = await import(
    "@/server/sa/pull-paye-into-company"
  );
  const { currentSaTaxYear } = await import("@/lib/sa-tax-year");
  const taxYear = input.taxYear || currentSaTaxYear().label;
  const pulled = await pullPayeIntoCompanyIncomes({
    taxpayer,
    companyIncomes: taxpayer.companyIncomes ?? [],
    taxYear,
  });

  const saved = await saveTaxpayerIncomes({
    clientId: input.clientId,
    taxpayerId: input.taxpayerId,
    companyIncomes: pulled.companyIncomes,
    otherIncomes: taxpayer.otherIncomes ?? [],
    taxYear,
  });

  return { taxpayer: saved, pulls: pulled.pulls };
}

const companyIncomeSchema = z.object({
  clientId: z.string(),
  companyName: z.string(),
  companyNumber: z.string().default(""),
  role: z.enum(["director", "shareholder", "director_shareholder"]),
  payePay: z.coerce.number().min(0).default(0),
  payeTax: z.coerce.number().min(0).default(0),
  payeRef: z.string().default(""),
  tips: z.coerce.number().min(0).default(0),
  benefits: z.coerce.number().min(0).default(0),
  employmentExpenses: z.coerce.number().min(0).default(0),
  dividends: z.coerce.number().min(0).default(0),
  shareholdingPct: z.coerce.number().min(0).max(100).default(0),
  subcontractorGross: z.coerce.number().min(0).default(0),
  subcontractorTax: z.coerce.number().min(0).default(0),
  directorLoan: z.coerce.number().min(0).default(0),
  directorLoanTaxable: z.boolean().default(false),
});

const seExpensesSchema = z
  .object({
    goods: z.coerce.number().min(0).default(0),
    carVanTravel: z.coerce.number().min(0).default(0),
    wages: z.coerce.number().min(0).default(0),
    rentRatesPower: z.coerce.number().min(0).default(0),
    repairs: z.coerce.number().min(0).default(0),
    professionalFees: z.coerce.number().min(0).default(0),
    interestCharges: z.coerce.number().min(0).default(0),
    officeCosts: z.coerce.number().min(0).default(0),
    other: z.coerce.number().min(0).default(0),
  })
  .optional();

const propExpensesSchema = z
  .object({
    rentsRatesInsurance: z.coerce.number().min(0).default(0),
    repairs: z.coerce.number().min(0).default(0),
    nonResidentialFinance: z.coerce.number().min(0).default(0),
    legalFees: z.coerce.number().min(0).default(0),
    services: z.coerce.number().min(0).default(0),
    other: z.coerce.number().min(0).default(0),
    domesticItems: z.coerce.number().min(0).default(0),
    residentialFinance: z.coerce.number().min(0).default(0),
  })
  .optional();

const otherIncomeSchema = z.object({
  id: z.string(),
  kind: z.enum([
    "rental",
    "taxi",
    "payroll_other",
    "self_employment",
    "other",
  ]),
  label: z.string().default(""),
  businessDescription: z.string().default(""),
  businessPostcode: z.string().default(""),
  amount: z.coerce.number().min(0).default(0),
  otherBusinessIncome: z.coerce.number().min(0).default(0),
  taxTakenOff: z.coerce.number().min(0).default(0),
  expenses: z.coerce.number().min(0).default(0),
  seExpenses: seExpensesSchema,
  propExpenses: propExpensesSchema,
  propertyCount: z.coerce.number().min(0).default(0),
  claimTradingAllowance: z.boolean().default(false),
  claimPropertyAllowance: z.boolean().default(false),
});

export async function saveTaxpayerIncomes(input: {
  clientId: string;
  taxpayerId: string;
  companyIncomes: SaCompanyIncome[];
  otherIncomes: SaOtherIncome[];
  /** Active SA tax year to refresh (defaults to current filing year). */
  taxYear?: string;
  /** When false, skip cache revalidation (must not run during RSC render). */
  revalidate?: boolean;
}) {
  const client = await getClient(input.clientId);
  const list = [...(client.deskProfile?.saTaxpayers ?? [])];
  const idx = list.findIndex((t) => t.id === input.taxpayerId);
  if (idx < 0) throw new Error("Taxpayer not found");
  const companies = input.companyIncomes.map((c) =>
    companyIncomeSchema.parse(c),
  );
  const others = input.otherIncomes.map((o) => otherIncomeSchema.parse(o));
  const row: SaTaxpayer = {
    ...list[idx]!,
    companyIncomes: companies,
    otherIncomes: others,
    updatedAt: new Date().toISOString(),
  };
  // Persist via upsert fields — write full taxpayer through upsertSaTaxpayer path
  const { syncWriteTaxpayer } = await import("@/server/actions/sa-taxpayers");
  const doRevalidate = input.revalidate !== false;
  const saved = await syncWriteTaxpayer(input.clientId, row, {
    revalidate: doRevalidate,
  });

  // Push company / other income onto an *existing* SA100 draft only.
  // Never create a new draft from income — that resurrected deleted returns.
  try {
    const { accumulateSa100FromIncome } = await import("@/lib/sa-income");
    const { filingSaTaxYear, parseSaTaxYearLabel } = await import(
      "@/lib/sa-tax-year"
    );
    const {
      getSa100Draft,
      saveSa100Draft,
      listSa100Returns,
      isSa100BlankStart,
    } = await import("@/server/actions/sa100");
    const requested =
      (input.taxYear && parseSaTaxYearLabel(input.taxYear)?.label) || null;
    const returns = await listSa100Returns(input.clientId, input.taxpayerId);
    const openDraft = returns.find((r) => r.status === "draft");
    const taxYear =
      requested || openDraft?.taxYear || filingSaTaxYear().label;
    if (await isSa100BlankStart(input.clientId, taxYear, input.taxpayerId)) {
      /* Deleted draft — leave SA100 empty until accountant opens/saves again. */
    } else {
      const existingDraft = await getSa100Draft(
        input.clientId,
        taxYear,
        input.taxpayerId,
      );
      if (existingDraft) {
        const merged = accumulateSa100FromIncome(saved, {
          ...existingDraft.draft,
          taxYear,
        });
        await saveSa100Draft({
          clientId: input.clientId,
          taxpayerId: input.taxpayerId,
          draft: merged,
        });
      }
    }
  } catch {
    /* SA100 sync is best-effort — income save still succeeded */
  }

  if (doRevalidate) {
    revalidatePath(`/clients/${input.clientId}/self-assessment`);
    revalidatePath(`/self-assessment`, "layout");
  }
  return saved;
}

export async function addOtherIncomeLine(input: {
  clientId: string;
  taxpayerId: string;
  kind: SaOtherIncomeKind;
  label?: string;
}) {
  const client = await getClient(input.clientId);
  const t = (client.deskProfile?.saTaxpayers ?? []).find(
    (x) => x.id === input.taxpayerId,
  );
  if (!t) throw new Error("Taxpayer not found");

  // Avoid stacking blank duplicates of the same source kind.
  const alreadyBlank = (t.otherIncomes ?? []).some(
    (o) =>
      o.kind === input.kind &&
      !o.amount &&
      !o.expenses &&
      !(o.otherBusinessIncome ?? 0) &&
      !o.taxTakenOff,
  );
  if (alreadyBlank) {
    return t;
  }

  const others = [
    ...(t.otherIncomes ?? []),
    {
      id: crypto.randomUUID(),
      kind: input.kind,
      label: input.label ?? "",
      businessDescription:
        input.kind === "taxi" ? "Taxi / private hire" : "",
      businessPostcode: "",
      amount: 0,
      otherBusinessIncome: 0,
      taxTakenOff: 0,
      expenses: 0,
      propertyCount: input.kind === "rental" ? 1 : 0,
      claimTradingAllowance: false,
      claimPropertyAllowance: false,
    },
  ];
  return saveTaxpayerIncomes({
    clientId: input.clientId,
    taxpayerId: input.taxpayerId,
    companyIncomes: t.companyIncomes ?? [],
    otherIncomes: others,
  });
}

export async function removeOtherIncomeLine(input: {
  clientId: string;
  taxpayerId: string;
  lineId: string;
}) {
  const client = await getClient(input.clientId);
  const t = (client.deskProfile?.saTaxpayers ?? []).find(
    (x) => x.id === input.taxpayerId,
  );
  if (!t) throw new Error("Taxpayer not found");
  return saveTaxpayerIncomes({
    clientId: input.clientId,
    taxpayerId: input.taxpayerId,
    companyIncomes: t.companyIncomes ?? [],
    otherIncomes: (t.otherIncomes ?? []).filter((o) => o.id !== input.lineId),
  });
}
