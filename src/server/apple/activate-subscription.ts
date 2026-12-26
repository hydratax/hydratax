import { isMemoryStore, isSupabaseConfigured } from "@/lib/env";
import { memoryStore } from "@/server/demo/store";
import { scaleBandForPlanKey } from "@/lib/apple-iap";
import type { VerifiedApplePurchase } from "@/server/apple/verify-transaction";

function planKeyToKeep(existing: string | null | undefined, incoming: string) {
  if (!existing) return incoming;
  const existingBand = scaleBandForPlanKey(existing);
  const incomingBand = scaleBandForPlanKey(incoming);
  if (
    existingBand != null &&
    incomingBand != null &&
    existingBand === incomingBand
  ) {
    return existing;
  }
  return incoming;
}

export async function activateAppleSubscription(
  practiceId: string,
  purchase: VerifiedApplePurchase,
) {
  const sessionId = `apple:${purchase.originalTransactionId}`;
  const subscriptionId = `apple:${purchase.originalTransactionId}`;

  if (isMemoryStore()) {
    const existing = memoryStore.subscriptions.find(
      (row) => row.stripeSessionId === sessionId,
    );
    if (existing) {
      existing.planKey = planKeyToKeep(existing.planKey, purchase.planKey);
      existing.status = "active";
      existing.practiceId = practiceId;
    } else {
      memoryStore.subscriptions.push({
        id: crypto.randomUUID(),
        practiceId,
        planKey: purchase.planKey,
        status: "active",
        stripeSessionId: sessionId,
        trialEndsAt: null,
        createdAt: new Date().toISOString(),
      });
    }
    return;
  }

  if (!isSupabaseConfigured()) {
    throw new Error("Billing storage is unavailable");
  }

  const { getBillingWriteClient } = await import(
    "@/server/billing/admin-client"
  );
  const supabase = await getBillingWriteClient();
  if (!supabase) throw new Error("Billing storage is unavailable");

  const { data: existing } = await supabase
    .from("practice_subscriptions")
    .select("id, practice_id, plan_key")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();

  if (existing?.id) {
    if (existing.practice_id !== practiceId) {
      throw new Error("This App Store purchase belongs to another practice");
    }
    const { error } = await supabase
      .from("practice_subscriptions")
      .update({
        plan_key: planKeyToKeep(existing.plan_key, purchase.planKey),
        status: "active",
        stripe_subscription_id: subscriptionId,
      })
      .eq("id", existing.id);
    if (error) throw new Error("Could not update the App Store subscription");
    return;
  }

  const { error } = await supabase.from("practice_subscriptions").insert({
    practice_id: practiceId,
    plan_key: purchase.planKey,
    status: "active",
    stripe_session_id: sessionId,
    stripe_subscription_id: subscriptionId,
  });
  if (error) throw new Error("Could not save the App Store subscription");
}

export async function setAppleSubscriptionStatus(
  originalTransactionId: string,
  status: "active" | "cancelled",
  planKey?: string,
) {
  const sessionId = `apple:${originalTransactionId}`;

  if (isMemoryStore()) {
    for (const row of memoryStore.subscriptions) {
      if (row.stripeSessionId === sessionId) {
        row.status = status;
        if (planKey) row.planKey = planKey;
      }
    }
    return;
  }

  if (!isSupabaseConfigured()) return;
  const { getBillingWriteClient } = await import(
    "@/server/billing/admin-client"
  );
  const supabase = await getBillingWriteClient();
  if (!supabase) return;

  const patch: { status: "active" | "cancelled"; plan_key?: string } = {
    status,
  };
  if (planKey) patch.plan_key = planKey;
  await supabase
    .from("practice_subscriptions")
    .update(patch)
    .eq("stripe_session_id", sessionId);
}
