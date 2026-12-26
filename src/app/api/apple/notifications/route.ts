import { NextResponse } from "next/server";
import { isSecretarialScaleProduct } from "@/lib/apple-iap";
import { setAppleSubscriptionStatus } from "@/server/apple/activate-subscription";
import { verifyAppleNotification } from "@/server/apple/verify-transaction";

const END_TYPES = new Set([
  "EXPIRED",
  "GRACE_PERIOD_EXPIRED",
  "REFUND",
  "REVOKE",
]);

const KEEP_TYPES = new Set([
  "SUBSCRIBED",
  "DID_RENEW",
  "DID_CHANGE_RENEWAL_PREF",
  "OFFER_REDEEMED",
]);

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | { signedPayload?: string }
    | null;
  if (!body?.signedPayload) {
    return NextResponse.json({ error: "Unavailable" }, { status: 400 });
  }

  try {
    const note = await verifyAppleNotification(body.signedPayload);
    if (!note.purchase) {
      return NextResponse.json({ ok: true });
    }
    if (note.purchase.revoked || END_TYPES.has(note.notificationType)) {
      await setAppleSubscriptionStatus(
        note.purchase.originalTransactionId,
        "cancelled",
      );
    } else if (KEEP_TYPES.has(note.notificationType)) {
      await setAppleSubscriptionStatus(
        note.purchase.originalTransactionId,
        "active",
        isSecretarialScaleProduct(note.purchase.productId)
          ? undefined
          : note.purchase.planKey,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[apple-iap] notification rejected", error);
    return NextResponse.json({ error: "Unavailable" }, { status: 400 });
  }
}
