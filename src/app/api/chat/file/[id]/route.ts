import { NextResponse } from "next/server";
import { getOptionalSession } from "@/server/auth/session";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getOptionalSession();
  if (!session || session.local || !isSupabaseConfigured()) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const { id } = await context.params;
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
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const key = String(msg.storage_key);
  const filename = String(msg.filename).replace(/["\\\r\n]/g, "_");
  const contentType = String(msg.content_type || "application/octet-stream");

  let bytes: Uint8Array | null = null;
  if (key.startsWith("data:")) {
    const b64 = key.split(",")[1] ?? "";
    bytes = new Uint8Array(Buffer.from(b64, "base64"));
  } else if (key.startsWith("r2://")) {
    const { getR2Object } = await import("@/server/storage/r2");
    const objectKey = key.replace(/^r2:\/\//, "");
    const obj = await getR2Object(objectKey);
    if (obj.body) bytes = new Uint8Array(obj.body);
  }

  if (!bytes) {
    return NextResponse.json({ error: "File unavailable" }, { status: 404 });
  }

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
