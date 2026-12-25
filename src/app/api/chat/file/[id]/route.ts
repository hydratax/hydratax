import { NextResponse } from "next/server";
import { requireApiSession } from "@/server/auth/api-session";
import { isSupabaseConfigured } from "@/lib/env";
import { attachmentDisposition, safeDownloadContentType } from "@/lib/file-types";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;
  if (session.local || !isSupabaseConfigured()) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401, headers: NO_STORE });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "File not found" }, { status: 404, headers: NO_STORE });
  }

  const supabase = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? (await import("@/lib/supabase")).getSupabaseAdmin()
    : await (await import("@/lib/supabase/server")).createClient();

  const { data: msg } = await supabase
    .from("practice_chat_messages")
    .select("filename, content_type, storage_key, sender_user_id, recipient_user_id")
    .eq("id", id)
    .eq("practice_id", session.practiceId)
    .maybeSingle();

  if (
    !msg?.storage_key ||
    !msg.filename ||
    (msg.recipient_user_id &&
      msg.recipient_user_id !== session.userId &&
      msg.sender_user_id !== session.userId)
  ) {
    return NextResponse.json({ error: "File not found" }, { status: 404, headers: NO_STORE });
  }

  const key = String(msg.storage_key);
  const filename = String(msg.filename).replace(/["\\\r\n]/g, "_");
  const contentType = safeDownloadContentType(String(msg.content_type || "application/octet-stream"));

  let bytes: Uint8Array | null = null;
  if (key.startsWith("data:")) {
    const b64 = key.split(",")[1] ?? "";
    bytes = new Uint8Array(Buffer.from(b64, "base64"));
  } else if (key.startsWith("r2://")) {
    const { getR2Object } = await import("@/server/storage/r2");
    const objectKey = key.replace(/^r2:\/\//, "");
    if (
      !objectKey.startsWith(`practices/${session.practiceId}/`) ||
      objectKey.includes("..") ||
      objectKey.includes("\\")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
    }
    const obj = await getR2Object(objectKey);
    if (obj.body) bytes = new Uint8Array(obj.body);
  }

  if (!bytes) {
    return NextResponse.json({ error: "File unavailable" }, { status: 404, headers: NO_STORE });
  }

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": attachmentDisposition(filename),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "private, no-store",
    },
  });
}
