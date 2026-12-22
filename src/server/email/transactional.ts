import { PRACTICE_TRIAL_DAYS } from "@/lib/trial";
import { isProduction, maskEmails } from "@/lib/redact";
import { PRACTICE_PLAN_PRICE_POUNDS, formatGBP } from "@/lib/pricing";
import { describeCheckoutPlan } from "@/lib/checkout-plan-copy";
import { getCheckoutPlan } from "@/lib/checkout-plans";

export type EmailAttachment = {
  filename: string;
  /** Base64-encoded file contents */
  content: string;
  contentType?: string;
};

/**
 * Wrap any HTML fragment in the HydraTax branded email shell (header with logo,
 * clean card body, and website-themed footer with links). Full `<!DOCTYPE` docs
 * are left untouched so custom templates still work.
 */
export function wrapBrandedEmailHtml(
  innerHtml: string,
  opts?: { preheader?: string },
): string {
  if (/^\s*<!doctype\s+html/i.test(innerHtml) || /^\s*<html[\s>]/i.test(innerHtml)) {
    return innerHtml;
  }
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ?? "https://hydratax.uk"
  ).replace(/\/$/, "");
  const logoUrl = "https://hydratax.uk/brand/logo.png";
  const year = new Date().getFullYear();
  const preheader = opts?.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(opts.preheader)}</div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
</head>
<body style="margin:0;padding:0;background-color:#f6f5f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;">
  ${preheader}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f6f5f0;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f766e;padding:20px 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:12px;">
                    <img src="${logoUrl}" alt="HydraTax" width="34" height="34" style="display:block;border-radius:9999px;background-color:#ffffff;padding:3px;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="font-family:Georgia,'Times New Roman',serif;font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">HydraTax</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px 28px;font-size:15px;line-height:1.6;color:#1f2937;">
              ${innerHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#fafaf7;border-top:1px solid #e5e7eb;padding:20px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="vertical-align:middle;padding-right:8px;">
                          <img src="${logoUrl}" alt="" width="20" height="20" style="display:block;border-radius:9999px;background-color:#ffffff;padding:2px;border:1px solid #e5e7eb;" />
                        </td>
                        <td style="vertical-align:middle;font-size:13px;font-weight:600;color:#111827;">
                          HydraTax
                        </td>
                      </tr>
                    </table>
                    <p style="margin:6px 0 0 0;font-size:12px;line-height:1.5;color:#6b7280;">
                      UK Tax, Accounts &amp; Payroll Filing Platform
                    </p>
                    <p style="margin:8px 0 0 0;font-size:12px;line-height:1.5;color:#6b7280;">
                      <a href="${appUrl}" style="color:#0f766e;text-decoration:none;font-weight:600;">hydratax.uk</a>
                      &nbsp;&middot;&nbsp;
                      <a href="mailto:info@hydratax.uk" style="color:#6b7280;text-decoration:none;">info@hydratax.uk</a>
                      &nbsp;&middot;&nbsp;
                      <a href="${appUrl}/privacy" style="color:#6b7280;text-decoration:none;">Privacy</a>
                      &nbsp;&middot;&nbsp;
                      <a href="${appUrl}/terms" style="color:#6b7280;text-decoration:none;">Terms</a>
                    </p>
                    <p style="margin:8px 0 0 0;font-size:11px;color:#9ca3af;">
                      &copy; ${year} HydraTax. All rights reserved.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendTransactionalEmail(opts: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  from?: string;
  listUnsubscribeUrl?: string;
  attachments?: EmailAttachment[];
}): Promise<"resend" | "logged"> {
  const resendKey = process.env.RESEND_API_KEY;
  const from =
    opts.from ??
    process.env.EMAIL_FROM ??
    "HydraTax <onboarding@resend.dev>";
  const recipients = Array.isArray(opts.to) ? opts.to : [opts.to];

  if (!process.env.EMAIL_FROM && !opts.from) {
    console.warn(
      "[email] EMAIL_FROM is unset — using onboarding@resend.dev (only delivers to the Resend account owner). Set EMAIL_FROM=HydraTax <info@hydratax.uk> after verifying the domain in Resend.",
    );
  }

  if (resendKey) {
    const headers: Record<string, string> = {};
    if (opts.listUnsubscribeUrl) {
      // RFC 8058 one-click needs a POST-capable endpoint: point the header at
      // /api/unsubscribe (the visible link keeps using the /unsubscribe page).
      const oneClick = opts.listUnsubscribeUrl.replace(
        /\/unsubscribe\?/,
        "/api/unsubscribe?",
      );
      headers["List-Unsubscribe"] = `<${oneClick}>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject: opts.subject,
        text: opts.text,
        html: opts.html
          ? wrapBrandedEmailHtml(opts.html, { preheader: opts.subject })
          : undefined,
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        ...(Object.keys(headers).length ? { headers } : {}),
        ...(opts.attachments?.length
          ? {
              attachments: opts.attachments.map((a) => ({
                filename: a.filename,
                content: a.content,
                ...(a.contentType ? { content_type: a.contentType } : {}),
              })),
            }
          : {}),
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Email provider error: ${err.slice(0, 200)}`);
    }
    return "resend";
  }

  console.warn(
    "[email:logged] RESEND_API_KEY is unset — email was not sent. Set RESEND_API_KEY (and EMAIL_FROM) in Netlify/production env.",
    {
      // Recipients masked; body preview only outside production (it can hold
      // magic links / personal data).
      to: maskEmails(opts.to),
      subject: opts.subject,
      ...(isProduction() ? {} : { text: opts.text.slice(0, 200) }),
      attachments: opts.attachments?.length ?? 0,
    },
  );
  // In production, never report success when nothing was delivered — desk UI
  // freezes on throw instead of telling the accountant the email went out.
  if (isProduction()) {
    throw new Error(
      "Email not configured: set RESEND_API_KEY and EMAIL_FROM, or connect a practice mailbox.",
    );
  }
  return "logged";
}

export function trialEndingEmailContent(opts: {
  practiceName: string;
  trialEndsAt: Date;
  appUrl: string;
  /** Stored plan key so Enterprise is not billed as Small Firm £79 in copy. */
  planKey?: string | null;
}) {
  const endLabel = opts.trialEndsAt.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const copy = describeCheckoutPlan(opts.planKey ?? "practice:Practice");
  const plan = opts.planKey ? getCheckoutPlan(opts.planKey) : null;
  const priceLabel =
    copy.priceLabel ||
    (plan && plan.amountPence > 0
      ? `${formatGBP(plan.amountPence / 100)}/${plan.interval === "year" ? "year" : "month"}`
      : `£${PRACTICE_PLAN_PRICE_POUNDS}/month`);
  const planTitle = copy.title || "your HydraTax plan";
  const subject = `Your HydraTax free trial ends tomorrow`;
  const text = `Hi,

Your ${PRACTICE_TRIAL_DAYS}-day HydraTax trial for ${opts.practiceName} (${planTitle}) ends on ${endLabel}.

Tomorrow (day 8) your saved card will be charged ${priceLabel} unless you cancel before then.

• Keep the plan: do nothing — billing starts tomorrow on the card saved at checkout.
• Cancel with no charge: ${opts.appUrl}/settings/account before the trial ends.
• Live HMRC / Companies House submit during trial ends the trial and charges now.

Prepare returns freely during the trial; live government submission is not included until billed.

— HydraTax
`;

  const html = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;color:#0a0a0a;line-height:1.5;max-width:560px;margin:0 auto;padding:24px;">
  <p style="font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:#0f766e;font-weight:700;">HydraTax</p>
  <h1 style="font-size:28px;margin:8px 0 16px;">Your free trial ends tomorrow</h1>
  <p>Your ${PRACTICE_TRIAL_DAYS}-day trial for <strong>${escapeHtml(opts.practiceName)}</strong> (<strong>${escapeHtml(planTitle)}</strong>) ends on <strong>${endLabel}</strong>.</p>
  <p>Tomorrow (day 8) your saved card will be charged <strong>${escapeHtml(priceLabel)}</strong> unless you cancel before then.</p>
  <ul>
    <li><strong>Keep the plan:</strong> do nothing — billing starts tomorrow on the card saved at checkout.</li>
    <li><strong>Cancel with no charge:</strong> open <a href="${opts.appUrl}/settings/account">Subscription settings</a> before the trial ends.</li>
    <li><strong>Live submit now:</strong> confirming an HMRC or Companies House filing ends the trial and charges your card.</li>
  </ul>
  <p style="color:#3a4248;font-size:14px;">You can prepare returns during the trial; live government submission is not included until billed.</p>
  <p style="margin-top:28px;"><a href="${opts.appUrl}/dashboard" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:600;">Open practice desk</a></p>
</body></html>`;

  return { subject, text, html };
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Confirm cancellation while trial access continues until trialEndsAt. */
export function trialCancelledEmailContent(opts: {
  practiceName: string;
  trialEndsAt: Date;
  appUrl: string;
  planKey?: string | null;
}) {
  const endLabel = opts.trialEndsAt.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const copy = describeCheckoutPlan(opts.planKey ?? "practice:Practice");
  const planTitle = copy.title || "your HydraTax plan";
  const subject = "Your HydraTax subscription is cancelled";
  const text = `Hi,

Your HydraTax subscription for ${opts.practiceName} (${planTitle}) has been cancelled. You will not be charged.

You can keep using HydraTax until your free trial ends on ${endLabel}. After that, the desk will lock until you choose a plan again.

Open your desk: ${opts.appUrl}/dashboard
Restart a plan anytime: ${opts.appUrl}/pricing

— HydraTax
`;
  const html = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;color:#0a0a0a;line-height:1.5;max-width:560px;margin:0 auto;padding:24px;">
  <p style="font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:#0f766e;font-weight:700;">HydraTax</p>
  <h1 style="font-size:28px;margin:8px 0 16px;">Subscription cancelled</h1>
  <p>Your subscription for <strong>${escapeHtml(opts.practiceName)}</strong> (<strong>${escapeHtml(planTitle)}</strong>) has been cancelled. <strong>You will not be charged.</strong></p>
  <p>You can keep using HydraTax until your free trial ends on <strong>${endLabel}</strong>. After that, the desk locks until you choose a plan again.</p>
  <p style="margin-top:28px;"><a href="${opts.appUrl}/dashboard" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:600;">Open practice desk</a></p>
  <p style="margin-top:16px;"><a href="${opts.appUrl}/pricing" style="color:#0f766e;font-weight:600;">View plans</a></p>
</body></html>`;
  return { subject, text, html };
}
