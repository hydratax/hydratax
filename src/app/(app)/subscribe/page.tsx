import { redirect } from "next/navigation";
import { NativeSubscribePanel } from "@/components/billing/native-subscribe-panel";
import { requireSession } from "@/server/auth/session";
import { isNativeAppServerRequest } from "@/server/native-request";

export const metadata = { title: "Plans — HydraTax" };
export const dynamic = "force-dynamic";

export default async function SubscribePage() {
  const session = await requireSession();
  if (!(await isNativeAppServerRequest())) {
    redirect("/pricing");
  }

  return (
    <div className="space-y-6">
      <h1 className="display text-4xl text-ink">Plans</h1>
      {session.role === "owner" ? (
        <NativeSubscribePanel accountToken={session.userId} />
      ) : (
        <p className="text-sm text-ink-soft">
          Ask the practice owner to choose a plan.
        </p>
      )}
    </div>
  );
}
