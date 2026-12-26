import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getApiSession } from "@/server/auth/api-session";
import { SignInForm } from "@/components/forms/sign-in-form";
import { HydraLoader } from "@/components/ui/hydra-loader";
import Link from "next/link";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "HydraTax App",
  robots: { index: false, follow: false },
};

/**
 * Dedicated entry screen for the native iOS / Android app (capacitor.config.ts -> /app).
 * Skips the marketing landing page completely: signed-in users jump straight to
 * /dashboard; signed-out users see a clean, native-style sign-in screen.
 */
export default async function MobileAppEntryPage() {
  const auth = await getApiSession();
  if (!auth.ok && auth.code === "mfa_required") {
    redirect("/verify-2fa?next=%2Fdashboard");
  }
  if (auth.ok && auth.session && !auth.session.local) {
    redirect("/dashboard");
  }

  return (
    <div
      style={{
        paddingTop: "calc(24px + env(safe-area-inset-top))",
        paddingBottom: "calc(24px + env(safe-area-inset-bottom))",
      }}
      className="flex min-h-[100dvh] flex-col items-center justify-center bg-gradient-to-b from-[#f1f8f7] via-white to-white px-5"
    >
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-sea/15 bg-white p-2.5 shadow-[0_14px_30px_-12px_rgba(15,118,110,0.4)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo.png"
              alt="HydraTax"
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="display mt-4 text-2xl font-semibold text-ink">
            HydraTax
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            Sign in to your UK tax &amp; practice workspace
          </p>
        </div>

        <Suspense fallback={<HydraLoader />}>
          <SignInForm emailOnly />
        </Suspense>
        <p className="text-center text-sm text-ink-soft">
          <Link href="/privacy" className="font-semibold text-sea">
            Privacy Notice
          </Link>
          {" · "}
          <Link href="/terms" className="font-semibold text-sea">
            Terms of Use
          </Link>
        </p>
      </div>
    </div>
  );
}
