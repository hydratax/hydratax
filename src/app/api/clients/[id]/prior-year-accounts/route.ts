import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getOptionalSession } from "@/server/auth/session";
import { getClient } from "@/server/actions/clients";
import { appendAuditEvent } from "@/server/audit/log";
import { saveAccountsComparatives } from "@/server/actions/accounts-comparatives";
import {
  EMPTY_COMPARATIVES,
  comparativesHaveFigures,
  type PriorYearComparatives,
} from "@/lib/accounting-periods";
import { extractComparativesFromFiledAccountsHtml } from "@/server/accounts/extract-filed-comparatives";
import { extractComparativesFromAccountsPages } from "@/server/accounts/parse-prior-accounts-pdf";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getOptionalSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    if (session.role === "readonly") {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const client = await getClient(id);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { ok: false, error: "Missing accounts file" },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const lowerName = file.name.toLowerCase();

    let comps: PriorYearComparatives = { ...EMPTY_COMPARATIVES };
    let pageCount = 1;

    if (
      lowerName.endsWith(".html") ||
      lowerName.endsWith(".xhtml") ||
      lowerName.endsWith(".htm") ||
      file.type.includes("html")
    ) {
      const html = new TextDecoder("utf-8").decode(bytes);
      comps = extractComparativesFromFiledAccountsHtml(html, {
        preferPriorColumn: false,
      });
    } else {
      let pages: string[] = [];
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const { linesFromPdfTextItems } = await import(
          "@/lib/bank/pdf-text-items-to-lines"
        );
        const doc = await pdfjs.getDocument({
          data: bytes.slice(),
          useSystemFonts: true,
        }).promise;
        pageCount = doc.numPages;
        for (let i = 1; i <= doc.numPages; i += 1) {
          const page = await doc.getPage(i);
          const content = await page.getTextContent();
          const items = (
            content.items as Array<{ str?: string; transform?: number[] }>
          )
            .filter(
              (it) => typeof it.str === "string" && Array.isArray(it.transform),
            )
            .map((it) => ({
              str: it.str!,
              transform: it.transform as number[],
            }));
          const pageText = linesFromPdfTextItems(items);
          if (pageText) pages.push(pageText);
        }
        await doc.destroy();
      } catch {
        pages = [];
      }

      if (pages.length === 0) {
        const { extractText, getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(bytes);
        const res = await extractText(pdf, { mergePages: false });
        pages = Array.isArray(res.text)
          ? res.text.map(String)
          : [String(res.text ?? "")];
        pageCount = pages.length;
      }

      comps = extractComparativesFromAccountsPages(pages);
    }

    if (comparativesHaveFigures(comps)) {
      await saveAccountsComparatives({ clientId: client.id, ...comps });
    }
    await appendAuditEvent({
      practiceId: session.practiceId,
      clientId: client.id,
      actorId: session.userId,
      action: "prior_year_accounts.upload",
      entityType: "prior_year_accounts",
      entityId: client.id,
      detail: { filename: file.name, count: pageCount },
    });
    revalidatePath(`/clients/${client.id}/accounts-pack`);

    const populatedCount = Object.values(comps).filter(
      (v) =>
        (typeof v === "number" && v !== 0) ||
        (v != null && typeof v === "object"),
    ).length;
    const note8Count = comps.priorNote8
      ? Object.keys(comps.priorNote8).length
      : 0;

    return NextResponse.json({
      ok: true,
      comparatives: comps,
      populatedCount,
      note8Count,
      pageCount,
    });
  } catch (err) {
    console.error("[prior-year-accounts upload] failed:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
