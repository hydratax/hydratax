import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { activateAppleSubscription } from "@/server/apple/activate-subscription";
import { verifyAppleTransaction } from "@/server/apple/verify-transaction";
import { isNativeAppRequest } from "@/lib/native-app";

const bodySchema = z.object({
  jws: z.string().min(20),
  companyCount: z.number().int().min(11).max(10_000).optional(),
});

export async function POST(req: Request) {
  const cookie = req.headers.get("cookie") ?? "";
  if (
    !isNativeAppRequest(
      req.headers.get("user-agent"),
      cookie.includes("hydra_native_preview=1") ? "1" : null,
    )
  ) {
    return NextResponse.json({ error: "Unavailable" }, { status: 404 });
  }

  const session = await requireSession();
  if (session.role !== "owner") {
    return NextResponse.json({ error: "Unavailable" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Unavailable" }, { status: 400 });
  }

  try {
    const purchase = await verifyAppleTransaction(
      parsed.data.jws,
      parsed.data.companyCount,
    );
    await activateAppleSubscription(session.practiceId, purchase);
    return NextResponse.json({ ok: true, planKey: purchase.planKey });
  } catch (error) {
    console.error("[apple-iap] transaction rejected", error);
    return NextResponse.json({ error: "Unavailable" }, { status: 400 });
  }
}
