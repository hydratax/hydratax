"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  resendSignupConfirmation,
  signInWithSupabase,
} from "@/server/actions/auth";
import { safeReturnPath } from "@/lib/auth-return";
import { messageFromUnknown } from "@/lib/action-error";
import {
  EXISTING_ACCOUNT_SIGN_IN_MESSAGE,
  isExistingAccountAuthError,
} from "@/lib/auth-errors";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { clearNavPending, markNavPending } from "@/components/pending-link";
import {
  AuthDivider,
  GoogleAuthButton,
} from "@/components/forms/google-auth-button";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { useNativeApp } from "@/hooks/use-native-app";

export function SignInForm({ emailOnly = false }: { emailOnly?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [resendPending, startResend] = useTransition();
  const confirmHint = searchParams.get("confirm") === "1";
  const existsHint = searchParams.get("exists") === "1";
  const confirmedHint = searchParams.get("confirmed") === "1";
  const resetDone = searchParams.get("reset") === "1";
  const sessionExpired = searchParams.get("expired") === "1";
  const oauthError = searchParams.get("error");
  const oauthFailed = oauthError === "auth";
  const pkceFailed = oauthError === "pkce";
  const oauthAccountExists = oauthError === "account_exists";
  const hasOauthQueryError = oauthAccountExists || oauthFailed || pkceFailed;
  const next = safeReturnPath(searchParams.get("next"));
  // Hold OAuth error UI until we know there isn't already a live session
  // (successful Google sign-in can briefly land here after a code replay).
  const [sessionChecked, setSessionChecked] = useState(!hasOauthQueryError);
  const [signedIn, setSignedIn] = useState(false);
  const nativeApp = useNativeApp();
  const ownAccountOnly = emailOnly || nativeApp;

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setSessionChecked(true);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const supabase = createClient();
        // Cookie session is enough here — avoid Auth getUser rate limits on the sign-in page.
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (cancelled) return;
        if (session?.user) {
          setSignedIn(true);
          router.replace(next);
          router.refresh();
          return;
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setSessionChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, next]);

  const showOauthError = hasOauthQueryError && sessionChecked && !signedIn;

  const bannerError =
    error ??
    (showOauthError
      ? oauthAccountExists
        ? EXISTING_ACCOUNT_SIGN_IN_MESSAGE
        : pkceFailed
          ? "Google sign-in was interrupted (browser cookie missing). Try Google again in the same browser, or sign in with email and password."
          : "Google sign-in did not finish. Try again, or sign in with your email and password."
      : null);

  const bannerTitle = oauthAccountExists
    ? "Account already exists"
    : pkceFailed || oauthFailed
      ? "Google sign-in incomplete"
      : "Sign in blocked";

  if (signedIn || (hasOauthQueryError && !sessionChecked)) {
    return (
      <div className="w-full max-w-md space-y-3 rounded-2xl border border-line bg-white p-6 shadow-sm">
        <h1 className="display text-3xl text-ink">Sign in</h1>
        <p className="text-sm text-ink-soft">Finishing sign-in…</p>
      </div>
    );
  }

  return (
    <form
      className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-white p-6 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        markNavPending("Signing in…");
        const fd = new FormData(e.currentTarget);
        start(async () => {
          try {
            const res = await signInWithSupabase({
              email: String(fd.get("email") ?? ""),
              password: String(fd.get("password") ?? ""),
            });
            if (!res.ok) {
              clearNavPending();
              setError(
                res.error?.trim() && res.error.trim() !== "<none>"
                  ? res.error
                  : "Sign in failed. Check your email and password, then try again.",
              );
              return;
            }
            // Server already routes via /secure-device (and /verify-2fa when needed).
            let dest = res.redirectTo || next;
            if (dest.startsWith("/verify-2fa") && !dest.includes("next=")) {
              dest = `/verify-2fa?next=${encodeURIComponent(
                `/secure-device?next=${encodeURIComponent(next)}`,
              )}`;
            } else if (dest.startsWith("/secure-device")) {
              // Preserve the user's intended destination inside secure-device.
              const url = new URL(dest, "http://local");
              if (!url.searchParams.get("next") || url.searchParams.get("next") === "/dashboard") {
                url.searchParams.set("next", next);
              }
              dest = `${url.pathname}?${url.searchParams.toString()}`;
            }
            router.push(dest);
            router.refresh();
          } catch (err) {
            clearNavPending();
            setError(messageFromUnknown(err, "Sign in failed"));
          }
        });
      }}
    >
      <div>
        <h1 className="display text-3xl text-ink">Sign in</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Access your HydraTax practice desk.
        </p>
      </div>

      {confirmHint && !existsHint && (
        <div className="space-y-2 rounded-lg border border-sea/30 bg-sea/5 px-3 py-2 text-sm text-ink">
          <p>
            We sent a confirmation link from HydraTax. Check inbox and spam,
            open the link, then sign in here. If nothing arrives, use Resend
            below — or Forgot password if this email already had an account.
          </p>
          <button
            type="button"
            disabled={resendPending}
            className="text-xs font-semibold text-sea hover:underline disabled:opacity-60"
            onClick={() => {
              const emailInput = document.querySelector<HTMLInputElement>(
                'input[name="email"]',
              );
              const email = emailInput?.value?.trim() ?? "";
              setError(null);
              setInfo(null);
              startResend(async () => {
                const result = await resendSignupConfirmation(email);
                if (!result.ok) {
                  setError(result.error);
                  return;
                }
                setInfo(result.message);
              });
            }}
          >
            {resendPending ? "Sending…" : "Resend confirmation email"}
          </button>
        </div>
      )}

      {existsHint && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-ink">
          {EXISTING_ACCOUNT_SIGN_IN_MESSAGE}{" "}
          <Link href="/forgot-password" className="font-semibold text-sea hover:underline">
            Forgot password
          </Link>
        </p>
      )}

      {confirmedHint && (
        <p className="rounded-lg border border-sea/30 bg-sea/5 px-3 py-2 text-sm text-ink">
          Your email is confirmed. Sign in with the password you chose.
        </p>
      )}

      {info && (
        <p className="rounded-lg border border-sea/30 bg-sea/5 px-3 py-2 text-sm text-ink">
          {info}
        </p>
      )}

      {resetDone && (
        <p className="rounded-lg border border-sea/30 bg-sea/5 px-3 py-2 text-sm text-ink">
          Password updated. Sign in with your new password.
        </p>
      )}

      {sessionExpired && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-ink">
          Your session ended for security. Sign in again to continue.
        </p>
      )}

      {bannerError && (
        <FormErrorBanner
          surface="auth"
          error={bannerError}
          title={bannerTitle}
        />
      )}

      {showOauthError && (
        <p className="text-center text-sm text-ink-soft">
          <Link
            href="/forgot-password"
            className="font-semibold text-sea hover:underline"
          >
            Forgot password?
          </Link>
          {" · "}
          Use email and password below to sign in.
        </p>
      )}

      {ownAccountOnly ? null : (
        <>
          <GoogleAuthButton
            next={next}
            label="Sign in with Google"
            onError={(msg) => {
              setError(
                isExistingAccountAuthError(msg)
                  ? EXISTING_ACCOUNT_SIGN_IN_MESSAGE
                  : msg,
              );
            }}
          />
          <AuthDivider />
        </>
      )}

      <label className="block text-sm font-semibold text-ink">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="mt-1.5 w-full rounded-lg border border-line px-3 py-2.5 font-normal"
          placeholder="you@firm.co.uk"
        />
      </label>

      <label className="block text-sm font-semibold text-ink">
        <span className="flex items-center justify-between gap-2">
          Password
          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-sea hover:underline"
          >
            Forgot password?
          </Link>
        </span>
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="mt-1.5 w-full rounded-lg border border-line px-3 py-2.5 font-normal"
          placeholder="Your password"
        />
      </label>

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className={`btn btn-primary w-full ${pending ? "is-pending" : ""}`}
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>

      <p className="text-center text-sm text-ink-soft">
        No account?{" "}
        <Link
          href={`/create-account?next=${encodeURIComponent(next)}`}
          className="font-semibold text-sea"
        >
          Sign up
        </Link>
      </p>
    </form>
  );
}
