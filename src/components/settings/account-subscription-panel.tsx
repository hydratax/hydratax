"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  cancelPracticeSubscriptions,
  openBillingPortal,
  type AccountBillingSummary,
} from "@/server/actions/billing";
import { statusLabel } from "@/lib/subscription-features";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { isWithinTrialWindow } from "@/lib/trial";
import { NativePurchases } from "@capgo/native-purchases";

export function AccountSubscriptionPanel({
  billing,
  hidePurchases = false,
}: {
  billing: AccountBillingSummary;
  hidePurchases?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (!billing.isOwner) return null;

  const hasPlans = billing.subscriptions.length > 0;
  const onTrial = billing.subscriptions.some(
    (s) =>
      s.status === "trialing" ||
      (s.status === "canceling" &&
        s.trialEndsAt != null &&
        isWithinTrialWindow(s.trialEndsAt)) ||
      (s.trialEndsAt != null && isWithinTrialWindow(s.trialEndsAt)),
  );
  const alreadyCanceling = billing.subscriptions.some(
    (s) => s.status === "canceling",
  );

  function manageInStripe() {
    setError(null);
    setMessage(null);
    start(async () => {
      const res = await openBillingPortal();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      window.location.assign(res.url);
    });
  }

  function confirmUnsubscribe() {
    setError(null);
    setMessage(null);
    start(async () => {
      const res = await cancelPracticeSubscriptions();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setConfirmCancel(false);
      setMessage(res.message);
      router.refresh();
    });
  }

  const planSummary = hasPlans
    ? billing.subscriptions.map((s) => s.label).join(" · ")
    : "No active subscription";

  return (
    <details className="panel group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">
        <div>
          <h2 className="display text-2xl text-ink">Subscription</h2>
          <p className="mt-1 text-sm text-ink-soft">{planSummary}</p>
        </div>
        <span
          aria-hidden="true"
          className="text-sm font-semibold text-sea transition-transform group-open:rotate-180"
        >
          ▾
        </span>
      </summary>

      <div className="space-y-4 border-t border-line p-5">
        <p className="text-sm text-ink-soft">
          {hidePurchases
            ? billing.appleBilled
              ? "This plan is billed through the App Store. Cancel or change it in your Apple Account."
              : "Plan features for this practice. Subscribe in the app with your Apple Account."
            : "Plan features for this practice. Only the main account holder can change the payment card, cancel a trial, or end billing. Card changes run through Stripe's secure billing portal — HydraTax never stores full card numbers."}
        </p>

      {alreadyCanceling && onTrial ? (
        <div className="rounded-xl border border-sea/40 bg-sea/5 px-4 py-3 text-sm text-ink">
          <p className="font-semibold">Subscription cancelled</p>
          <p className="mt-1 text-ink-soft">
            You will not be charged. Keep using HydraTax until your free trial
            ends — then the desk locks until you choose a plan again.
          </p>
        </div>
      ) : onTrial ? (
        <div className="rounded-xl border border-amber-300/80 bg-amber-50 px-4 py-3 text-sm text-ink">
          <p className="font-semibold">Free trial in progress</p>
          <p className="mt-1 text-ink-soft">
            You can prepare returns and explore the desk. Live submission to
            HMRC or Companies House ends the trial and charges your saved card.
            Cancel within 7 days below to avoid any charge — you keep access
            until the trial ends.
          </p>
        </div>
      ) : null}

      {!hasPlans ? (
        <div className="rounded-xl border border-line bg-sand/30 px-4 py-3 text-sm text-ink-soft">
          {hidePurchases ? (
            <>
              No active subscription yet.{" "}
              <Link href="/subscribe" className="font-semibold text-sea hover:underline">
                View plans
              </Link>
            </>
          ) : (
            <>
              No active subscription yet.{" "}
              <Link href="/pricing" className="font-semibold text-sea hover:underline">
                View plans
              </Link>{" "}
              to start a trial or subscribe.
            </>
          )}
        </div>
      ) : (
        <ul className="space-y-4">
          {billing.subscriptions.map((sub) => (
            <li
              key={`${sub.planKey}:${sub.status}`}
              className="rounded-xl border border-line bg-white px-4 py-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-ink">{sub.label}</h3>
                <span className="text-xs font-semibold uppercase tracking-wider text-sea">
                  {statusLabel(sub.status, sub.trialEndsAt)}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5">
                {sub.features.map((f) => (
                  <li
                    key={f}
                    className="flex gap-2 text-sm text-ink-soft before:mt-2 before:h-1.5 before:w-1.5 before:shrink-0 before:rounded-full before:bg-sea before:content-['']"
                  >
                    {f}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      <FormErrorBanner error={error} />
      {message ? (
        <p className="rounded-lg border border-sea/30 bg-sea/5 px-3 py-2 text-sm text-ink">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {billing.stripeConfigured && !hidePurchases ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending}
            onClick={manageInStripe}
          >
            {pending ? "Opening…" : "Update payment card"}
          </button>
        ) : null}

        {hasPlans && !alreadyCanceling && !billing.appleBilled ? (
          confirmCancel ? (
            <div className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 sm:w-auto">
              <p className="text-sm text-ink">
                {onTrial
                  ? "Cancel with no charge? You can keep using HydraTax until your free trial ends."
                  : "Cancel at the end of the current period? You keep access until then."}
              </p>
              <button
                type="button"
                className="btn bg-red-700 text-white hover:bg-red-800"
                disabled={pending}
                onClick={confirmUnsubscribe}
              >
                {pending
                  ? "Cancelling…"
                  : onTrial
                    ? "Cancel — keep access until trial ends"
                    : "Confirm unsubscribe"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={pending}
                onClick={() => setConfirmCancel(false)}
              >
                Keep plan
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn border border-line bg-white text-ink hover:bg-sand"
              disabled={pending}
              onClick={() => {
                setError(null);
                setMessage(null);
                setConfirmCancel(true);
              }}
            >
              {onTrial ? "Cancel subscription" : "Unsubscribe"}
            </button>
          )
        ) : null}

        {hidePurchases ? (
          <>
            <Link href="/subscribe" className="btn btn-ghost">
              Change plan
            </Link>
            {billing.appleBilled ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  void NativePurchases.manageSubscriptions().catch(() => undefined);
                }}
              >
                Manage in App Store
              </button>
            ) : null}
          </>
        ) : (
          <Link href="/pricing" className="btn btn-ghost">
            Change plan
          </Link>
        )}
      </div>
      </div>
    </details>
  );
}
