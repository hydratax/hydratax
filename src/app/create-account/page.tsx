import { CreateAccountForm } from "@/components/forms/create-account-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { safeReturnPath } from "@/lib/auth-return";
import { getApiSession } from "@/server/auth/api-session";
import { signOutSupabase } from "@/server/actions/auth";
import { HydraLoader } from "@/components/ui/hydra-loader";
import { isNativeAppServerRequest } from "@/server/native-request";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign up — HydraTax",
  description:
    "Create a HydraTax account for your company, sole trader, partnership, or multi-client accountancy practice.",
};

export default async function CreateAccountPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string;
    plan?: string;
    cta?: string;
    email?: string;
    invite?: string;
  }>;
}) {
  const sp = await searchParams;
  const planParam = (sp.plan ?? "").trim();
  const returnPath = safeReturnPath(
    sp.next || (planParam ? `/pricing?plan=${planParam}` : null),
  );
  const inviteEmail = (sp.email ?? "").trim().toLowerCase();
  const isInvite = Boolean(sp.invite || inviteEmail);

  // Already signed in with a real, valid practice session → continue to plan checkout / next.
  const auth = await getApiSession();
  if (!auth.ok && auth.code === "mfa_required") {
    redirect(`/verify-2fa?next=${encodeURIComponent(returnPath)}`);
  }
  const session = auth.ok ? auth.session : null;
  if (session && !session.local) {
    const signedInEmail = (session.email ?? "").trim().toLowerCase();
    // An invite link belongs to the invitee. If someone else is signed in on
    // this browser, do not send them to their own desk — ask them to sign out.
    if (isInvite && signedInEmail !== inviteEmail) {
      const qs = new URLSearchParams();
      for (const [key, value] of Object.entries({
        next: sp.next,
        plan: sp.plan,
        cta: sp.cta,
        email: sp.email,
        invite: sp.invite,
      })) {
        if (value) qs.set(key, value);
      }
      return (
        <div className="min-h-screen">
          <SiteHeader />
          <main className="mx-auto max-w-xl px-4 py-8 md:px-6 md:py-14">
            <div className="panel space-y-5 p-6 md:p-8">
              <h1 className="display text-3xl text-ink">
                Accept your invitation
              </h1>
              <p className="text-ink-soft">
                This invitation is for{" "}
                <span className="font-semibold text-ink">{inviteEmail}</span>.
                You are signed in as{" "}
                <span className="font-semibold text-ink">
                  {session.email ?? "another account"}
                </span>
                .
              </p>
              <form action={signOutSupabase} className="space-y-3">
                <input
                  type="hidden"
                  name="next"
                  value={`/create-account?${qs.toString()}`}
                />
                <button type="submit" className="btn btn-primary w-full">
                  Sign out and continue
                </button>
              </form>
            </div>
          </main>
          <SiteFooter />
        </div>
      );
    }
    redirect(returnPath);
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main className="mx-auto max-w-2xl px-4 py-8 md:px-6 md:py-14">
        <Suspense fallback={<HydraLoader />}>
          <CreateAccountForm emailOnly={await isNativeAppServerRequest()} />
        </Suspense>
      </main>

      <SiteFooter />
    </div>
  );
}
