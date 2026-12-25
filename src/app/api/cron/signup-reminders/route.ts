import { NextRequest, NextResponse } from "next/server";
import { sendAbandonedSignupReminders } from "@/server/email/signup-reminders";
import { authorizeBearer } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(req: NextRequest) {
  const auth = authorizeBearer(req, process.env.CRON_SECRET, "Cron");
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: NO_STORE },
    );
  }
  const result = await sendAbandonedSignupReminders();
  return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
}
