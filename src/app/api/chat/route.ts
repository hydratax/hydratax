import { NextResponse } from "next/server";
import { requireApiSession } from "@/server/auth/api-session";
import { isMemoryStore, isSupabaseConfigured } from "@/lib/env";
import { canAccessModule } from "@/lib/access";
import { clientSlugFor } from "@/lib/client-slug";
import {
  displayPersonName,
  normalizePersonName,
  personKeySlug,
  type SaTaxpayer,
} from "@/lib/sa-taxpayer";
import type { PracticeChatMessage } from "@/lib/practice-tasks";
import { clientSearchText } from "@/lib/client-search";

export const runtime = "nodejs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CachedClients = {
  expiresAt: number;
  clients: Array<{
    id: string;
    href: string;
    name: string;
    subtitle: string | null;
    kind: "company" | "person";
    searchText?: string;
  }>;
};

const clientsCache = new Map<string, CachedClients>();
const CLIENTS_CACHE_TTL_MS = 60_000;

async function chatDb() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { getSupabaseAdmin } = await import("@/lib/supabase");
    return getSupabaseAdmin();
  }
  const { createClient } = await import("@/lib/supabase/server");
  return createClient();
}

export async function GET(request: Request) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;
  if (!isSupabaseConfigured() || isMemoryStore()) {
    return NextResponse.json({ messages: [], unread: {}, members: [], clients: [] });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "messages";

  try {
    const supabase = await chatDb();

    if (type === "clients") {
      // Only practitioners authorised for Self Assessment or Corporation Tax
      // may search by tax identifiers; admin-only or single-module staff only see names & company numbers.
      const access = session.moduleAccesses ?? session.moduleAccess;
      const canSeeTaxIds =
        session.role === "owner" ||
        canAccessModule(access, "self_assessment") ||
        canAccessModule(access, "corporation_tax");
      const cacheKey = `${session.practiceId}:${canSeeTaxIds ? "tax" : "basic"}:v2`;
      const now = Date.now();
      const hit = clientsCache.get(cacheKey);
      if (hit && hit.expiresAt > now) {
        return NextResponse.json(
          { clients: hit.clients },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      }

      // Lightweight query — scalar columns + ONLY the tiny saTaxpayers JSON sub-key
      // (avoids downloading heavy bankLedger / companies_house blobs).
      const { data, error } = await supabase
        .from("clients")
        .select(
          "id, name, company_number, type, utr, nino, contact_phone, address, sa_taxpayers:desk_profile->saTaxpayers",
        )
        .eq("practice_id", session.practiceId)
        .order("name", { ascending: true })
        .limit(500);

      if (error || !data) {
        return NextResponse.json({ clients: [] });
      }

      const peers = data.map((c) => ({
        id: String(c.id),
        name: String(c.name ?? ""),
      }));
      const seen = new Set<string>();
      const results: Array<{
        id: string;
        href: string;
        name: string;
        subtitle: string | null;
        kind: "company" | "person";
        searchText?: string;
      }> = [];

      const buildSearchText = (
        fields: Parameters<typeof clientSearchText>[0],
      ) => clientSearchText(fields);

      for (const c of data) {
        const id = String(c.id);
        const name = String(c.name ?? "").trim();
        if (!name) continue;
        const companyNumber = (c.company_number as string | null) ?? null;
        const utr = canSeeTaxIds ? ((c.utr as string | null) ?? null) : null;
        const nino = canSeeTaxIds ? ((c.nino as string | null) ?? null) : null;
        const phone = canSeeTaxIds
          ? ((c.contact_phone as string | null) ?? null)
          : null;
        const address = canSeeTaxIds
          ? ((c.address as string | null) ?? null)
          : null;
        const kindType = String(c.type ?? "limited_company");
        const slug = clientSlugFor({ id, name }, peers);
        const taxpayers = Array.isArray(c.sa_taxpayers)
          ? (c.sa_taxpayers as SaTaxpayer[])
          : [];
        const searchText = buildSearchText({
          name,
          utr,
          nino,
          phone,
          dateOfBirths: canSeeTaxIds
            ? taxpayers.map((person) => person.dateOfBirth)
            : [],
          utrs: canSeeTaxIds ? taxpayers.map((person) => person.utr) : [],
          ninos: canSeeTaxIds ? taxpayers.map((person) => person.nino) : [],
          phones: canSeeTaxIds ? taxpayers.map((person) => person.phone) : [],
          extra: [
            companyNumber,
            address,
            ...taxpayers.map((person) => person.fullName),
          ],
        });

        if (kindType === "sole_trader") {
          const key = `sa-sole:${id}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              id: key,
              href: `/clients/${encodeURIComponent(slug)}/self-assessment`,
              name,
              subtitle: nino
                ? `SA · NI ${nino}`
                : utr
                  ? `SA · UTR ${utr}`
                  : "Self Assessment",
              kind: "person",
              searchText,
            });
          }
        } else {
          const coKey = `co:${(companyNumber ?? name).trim().toLowerCase()}`;
          if (!seen.has(coKey)) {
            seen.add(coKey);
            results.push({
              id: `client:${id}`,
              href: `/clients/${slug}`,
              name,
              subtitle: companyNumber
                ? `Co. ${companyNumber}`
                : utr
                  ? `UTR ${utr}`
                  : null,
              kind: "company",
              searchText,
            });
          }
        }

        // Surface every Self Assessment person (director / shareholder / individual)
        // with identifiers restricted to staff authorised for tax desks.
        for (const tp of taxpayers) {
          const tpName = (tp?.fullName ?? "").trim();
          if (!tpName) continue;
          const normKey = normalizePersonName(tpName);
          if (!normKey) continue;
          const personId = `sa-person:${normKey}`;
          if (seen.has(personId)) continue;
          seen.add(personId);
          const displayName = displayPersonName(tpName);
          const tpSubtitle = [
            "SA",
            canSeeTaxIds && tp.nino ? tp.nino : null,
            canSeeTaxIds && tp.utr ? `UTR ${tp.utr}` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          results.push({
            id: personId,
            href: `/self-assessment/${personKeySlug(normKey)}`,
            name: displayName,
            subtitle: tpSubtitle || `SA · ${name}`,
            kind: "person",
            searchText: buildSearchText({
              name: displayName,
              dateOfBirth: canSeeTaxIds ? tp.dateOfBirth : null,
              utr: canSeeTaxIds ? tp.utr : null,
              nino: canSeeTaxIds ? tp.nino : null,
              phone: canSeeTaxIds ? tp.phone : null,
              extra: [
                tpName,
                canSeeTaxIds ? tp.address : null,
                canSeeTaxIds ? tp.email : null,
                tp.tradingAs,
                name,
                companyNumber,
              ],
            }),
          });
        }
      }

      results.sort((a, b) => a.name.localeCompare(b.name));
      clientsCache.set(cacheKey, {
        expiresAt: now + CLIENTS_CACHE_TTL_MS,
        clients: results,
      });
      return NextResponse.json(
        { clients: results },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (type === "bootstrap") {
      // Single-shot preload: fetches members, unread counts, and recent messages across
      // # Team channel + ALL DMs in ONE parallel round-trip so switching chats is 0ms instant.
      const allMsgsQuery = supabase
        .from("practice_chat_messages")
        .select(
          "id, practice_id, sender_user_id, recipient_user_id, body, filename, content_type, byte_size, read_at, created_at",
        )
        .eq("practice_id", session.practiceId)
        .or(
          `recipient_user_id.is.null,sender_user_id.eq.${session.userId},recipient_user_id.eq.${session.userId}`,
        )
        .order("created_at", { ascending: false })
        .limit(300);

      const unreadQuery = supabase
        .from("practice_chat_messages")
        .select("sender_user_id")
        .eq("practice_id", session.practiceId)
        .eq("recipient_user_id", session.userId)
        .is("read_at", null);

      const membersQuery = supabase
        .from("practice_members")
        .select("user_id, display_name, email")
        .eq("practice_id", session.practiceId)
        .order("created_at", { ascending: true });

      const [msgRes, unreadRes, membersRes] = await Promise.all([
        allMsgsQuery,
        unreadQuery,
        membersQuery,
      ]);

      const nameByUser = new Map<string, string>();
      const members = (membersRes.data ?? []).map((m) => {
        const uid = String(m.user_id);
        const name =
          (m.display_name as string) || (m.email as string) || "Team member";
        nameByUser.set(uid, name);
        return {
          userId: uid,
          name,
          email: (m.email as string) ?? "",
        };
      });

      const threads: Record<string, PracticeChatMessage[]> = { __team__: [] };
      const chronological = [...(msgRes.data ?? [])].reverse();
      for (const r of chronological) {
        const senderId = String(r.sender_user_id);
        const recipientId = (r.recipient_user_id as string | null) ?? null;
        const threadKey =
          recipientId === null
            ? "__team__"
            : senderId === session.userId
              ? recipientId
              : senderId;
        if (!threads[threadKey]) threads[threadKey] = [];
        threads[threadKey].push({
          id: String(r.id),
          practiceId: String(r.practice_id),
          senderUserId: senderId,
          senderName: nameByUser.get(senderId) ?? "Team member",
          recipientUserId: recipientId,
          body: String(r.body ?? ""),
          filename: (r.filename as string | null) ?? null,
          contentType: (r.content_type as string | null) ?? null,
          byteSize: (r.byte_size as number | null) ?? null,
          readAt: (r.read_at as string | null) ?? null,
          createdAt: String(r.created_at),
        });
      }

      const unread: Record<string, number> = {};
      for (const row of unreadRes.data ?? []) {
        const k = String(row.sender_user_id);
        unread[k] = (unread[k] ?? 0) + 1;
      }

      return NextResponse.json(
        { members, unread, threads },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    // type === "messages" (returns thread messages + unread counts + optional members in ONE request)
    const peerParam = url.searchParams.get("peer");
    const peerUserId = peerParam && peerParam !== "__team__" ? peerParam : null;
    if (peerUserId !== null && !UUID_RE.test(peerUserId)) {
      return NextResponse.json(
        { error: "Invalid peer id" },
        { status: 400, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const includeMembers = url.searchParams.get("includeMembers") === "1";

    let msgQuery = supabase
      .from("practice_chat_messages")
      .select(
        "id, practice_id, sender_user_id, recipient_user_id, body, filename, content_type, byte_size, read_at, created_at",
      )
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: true })
      .limit(200);

    if (peerUserId === null) {
      msgQuery = msgQuery.is("recipient_user_id", null);
    } else {
      msgQuery = msgQuery.or(
        `and(sender_user_id.eq.${session.userId},recipient_user_id.eq.${peerUserId}),and(sender_user_id.eq.${peerUserId},recipient_user_id.eq.${session.userId})`,
      );
    }

    const unreadQuery = supabase
      .from("practice_chat_messages")
      .select("sender_user_id")
      .eq("practice_id", session.practiceId)
      .eq("recipient_user_id", session.userId)
      .is("read_at", null);

    const membersQuery = supabase
      .from("practice_members")
      .select("user_id, display_name, email")
      .eq("practice_id", session.practiceId)
      .order("created_at", { ascending: true });

    const [msgRes, unreadRes, membersRes] = await Promise.all([
      msgQuery,
      unreadQuery,
      membersQuery,
    ]);

    const nameByUser = new Map<string, string>();
    const members = (membersRes.data ?? []).map((m) => {
      const uid = String(m.user_id);
      const name =
        (m.display_name as string) || (m.email as string) || "Team member";
      nameByUser.set(uid, name);
      return {
        userId: uid,
        name,
        email: (m.email as string) ?? "",
      };
    });

    const messages: PracticeChatMessage[] = (msgRes.data ?? []).map((r) => ({
      id: String(r.id),
      practiceId: String(r.practice_id),
      senderUserId: String(r.sender_user_id),
      senderName: nameByUser.get(String(r.sender_user_id)) ?? "Team member",
      recipientUserId: (r.recipient_user_id as string | null) ?? null,
      body: String(r.body ?? ""),
      filename: (r.filename as string | null) ?? null,
      contentType: (r.content_type as string | null) ?? null,
      byteSize: (r.byte_size as number | null) ?? null,
      readAt: (r.read_at as string | null) ?? null,
      createdAt: String(r.created_at),
    }));

    const unread: Record<string, number> = {};
    for (const row of unreadRes.data ?? []) {
      const k = String(row.sender_user_id);
      unread[k] = (unread[k] ?? 0) + 1;
    }

    return NextResponse.json(
      {
        messages,
        unread,
        ...(includeMembers ? { members } : {}),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json({ messages: [], unread: {}, members: [], clients: [] });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;
  if (!isSupabaseConfigured() || isMemoryStore()) {
    return NextResponse.json({ ok: true });
  }
  try {
    const body = (await request.json()) as {
      action?: string;
      peerUserId?: string | null;
    };
    if (
      body.action === "mark_read" &&
      body.peerUserId &&
      UUID_RE.test(body.peerUserId)
    ) {
      const supabase = await chatDb();
      await supabase
        .from("practice_chat_messages")
        .update({ read_at: new Date().toISOString() })
        .eq("practice_id", session.practiceId)
        .eq("sender_user_id", body.peerUserId)
        .eq("recipient_user_id", session.userId)
        .is("read_at", null);
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
