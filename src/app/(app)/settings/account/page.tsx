import Link from "next/link";
import { cookies, headers } from "next/headers";
import { moduleAccessLabel } from "@/lib/access";
import { isNativeAppRequest } from "@/lib/native-app";
import { requireSession } from "@/server/auth/session";
import { getAccountProfile, getPracticeEntitlements } from "@/server/actions/account";
import { getAccountBillingSummary } from "@/server/actions/billing";
import { getMfaSettings } from "@/server/actions/mfa";
import { AccountProfileForm } from "@/components/forms/account-profile-form";
import { AccountSubscriptionPanel } from "@/components/settings/account-subscription-panel";
import { MfaSettingsPanel } from "@/components/settings/mfa-settings-panel";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata = { title: "Account — HydraTax" };

export default async function AccountSettingsPage() {
  const session = await requireSession();
  const [profile, billing, mfa, entitlements] = await Promise.all([
    getAccountProfile(),
    getAccountBillingSummary(),
    getMfaSettings(),
    getPracticeEntitlements().catch(() => null),
  ]);
  const isSingleUser = !(entitlements?.modules.includes("practice_desk") ?? false);
  const canManageTeam = !isSingleUser && session.moduleAccesses.includes("full");
  const isOwner = session.role === "owner";
  const [hdrs, cookieStore] = await Promise.all([headers(), cookies()]);
  const isNativeApp = isNativeAppRequest(
    hdrs.get("user-agent"),
    cookieStore.get("hydra_native_preview")?.value,
  );

  return (
    <div className="space-y-6">
      <div>
        {!isSingleUser ? (
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
            Practice
          </p>
        ) : null}
        <h1 className="display mt-1 text-4xl text-ink">Account</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          {isSingleUser
            ? "Amend your personal details, security settings, and plan."
            : `Amend your name and practice details${
                isOwner
                  ? ", review your subscription, and manage team access."
                  : ". Create a team and assign PAYE, VAT, or Corporation Tax access from Team & roles."
              }`}
        </p>
      </div>

      <AccountProfileForm profile={profile} />

      <div id="two-factor">
        <MfaSettingsPanel initial={mfa} />
      </div>

      {isOwner ? (
        <AccountSubscriptionPanel billing={billing} hidePurchases={isNativeApp} />
      ) : null}

      <div className="panel p-5">
        <h2 className="display text-2xl text-ink">Privacy &amp; data</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Download a copy of your account data, or delete your HydraTax account.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/settings/privacy" className="btn btn-primary inline-flex">
            Privacy &amp; data
          </Link>
          <Link href="/privacy" className="btn btn-ghost inline-flex">
            Privacy Notice
          </Link>
        </div>
      </div>

      {!isSingleUser ? (
        canManageTeam ? (
          <div className="panel p-5">
            <h2 className="display text-2xl text-ink">Team & roles</h2>
            <p className="mt-2 text-sm text-ink-soft">
              Add colleagues and limit each person to payroll (PAYE), VAT, or
              corporation tax across all clients. One teammate can handle PAYE
              while another handles VAT.
            </p>
            <Link href="/settings/team" className="btn btn-primary mt-4 inline-flex">
              Manage team
            </Link>
          </div>
        ) : (
          <div className="panel p-5 text-sm text-ink-soft">
            Your login is limited to{" "}
            <span className="font-medium text-ink">
              {moduleAccessLabel(session.moduleAccesses)}
            </span>
            . Ask the practice owner if you need different access.
          </div>
        )
      ) : null}

      {isNativeApp ? (
        <div className="panel p-5">
          <SignOutButton
            next="/sign-in"
            className="btn btn-ghost w-full"
          />
        </div>
      ) : null}
    </div>
  );
}
