import { requireModule } from "@/server/auth/session";
import { getClient } from "@/server/actions/clients";
import { getSa100Return } from "@/server/actions/sa100";
import { buildSa302Pdf } from "@/server/sa100/pdf";
import { buildSa100PackPdf } from "@/server/sa100/pack";
import { protectClientPdf } from "@/server/pdf/lock-for-client";

async function lockedResponse(
  clientId: string,
  pdfBytes: Uint8Array,
  pdfFilename: string,
  dateOfBirth?: string | null,
  personalUtr?: string | null,
  extraHeaders?: Record<string, string>,
) {
  const result = await protectClientPdf({
    clientId,
    pdfBytes,
    pdfFilename,
    section: "sa",
    dateOfBirth,
    personalUtr,
  });
  if (result.locked) {
    return new Response(new Uint8Array(result.pack.bytes), {
      headers: {
        "Content-Type": result.pack.contentType,
        "Content-Disposition": `attachment; filename="${result.pack.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-HydraTax-Pdf-Lock": "dob",
        "X-HydraTax-Pdf-Lock-Hint": result.pack.passwordHint,
        ...extraHeaders,
      },
    });
  }
  return new Response(new Uint8Array(result.bytes), {
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      ...extraHeaders,
    },
  });
}

function inlineResponse(
  pdfBytes: Uint8Array,
  pdfFilename: string,
  extraHeaders?: Record<string, string>,
) {
  return new Response(new Uint8Array(pdfBytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdfFilename}"`,
      "Cache-Control": "private, no-store",
      ...extraHeaders,
    },
  });
}

export async function GET(
  request: Request,
  context: {
    params: Promise<{ id: string; returnId: string; doc: string }>;
  },
) {
  try {
    await requireModule("self_assessment");
    const { id, returnId, doc } = await context.params;
    const viewOnly = new URL(request.url).searchParams.get("view") === "1";
    const client = await getClient(id);
    const row = await getSa100Return(id, returnId);

    // Prefer the person named on the return — never fall back to a limited
    // company client name (that was appearing as a fake employer reference).
    const taxpayerName =
      row.draft.declarationName?.trim() ||
      (client.type === "limited_company" ? "" : client.name);
    const meta = {
      submissionRef: row.hmrcCorrelationId ?? null,
      status: row.status,
      taxYear: row.taxYear,
    };

    if (doc === "sa302.pdf") {
      const bytes = await buildSa302Pdf(
        row.calculation,
        taxpayerName,
        row.draft.utr || client.utr || "",
        meta,
      );
      if (viewOnly) {
        return inlineResponse(bytes, `SA302-${row.taxYear}.pdf`);
      }
      return lockedResponse(
        id,
        bytes,
        `SA302-${row.taxYear}.pdf`,
        row.draft.dateOfBirth,
        row.draft.utr || client.utr || null,
      );
    }

    if (doc === "sa100.pdf") {
      // SA100 download = main return + only the supplements required by income.
      const { bytes, supplements } = await buildSa100PackPdf(
        row.draft,
        taxpayerName,
        meta,
      );
      const userSlug =
        taxpayerName
          .trim()
          .replace(/[^a-zA-Z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 40) || "taxpayer";
      const filename = `SA100-${row.taxYear}-${userSlug}.pdf`;
      if (viewOnly) {
        return inlineResponse(bytes, filename, {
          "X-HydraTax-SA-Supplements": supplements.join(","),
        });
      }
      return lockedResponse(
        id,
        bytes,
        filename,
        row.draft.dateOfBirth,
        row.draft.utr || client.utr || null,
        { "X-HydraTax-SA-Supplements": supplements.join(",") },
      );
    }

    return new Response("Unknown document", { status: 404 });
  } catch {
    // Avoid a raw 500 tab that looks like the site crashed / closed.
    return new Response("Self Assessment document unavailable", { status: 404 });
  }
}
