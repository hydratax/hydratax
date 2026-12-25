import { getEnv, isSupabaseConfigured } from "@/lib/env";
import { safeErr } from "@/lib/redact";
import { sendTransactionalEmail } from "@/server/email/transactional";

export type SignupReminderModule =
  | "self-assessment"
  | "vat"
  | "ct600"
  | "payroll"
  | "company-secretarial"
  | "practice";

export type SignupReminderResult = {
  checked: number;
  sent: number;
  stoppedPurchased: number;
  skipped: number;
  errors: string[];
};

const JAN_2027_PROMO_END_MS = Date.parse("2027-01-31T23:59:59Z");
/** Wait at least 20h after signup before the first reminder. */
const MIN_AGE_MS = 20 * 60 * 60 * 1000;
/** Every other day (44h buffer around the daily 20:15 UTC cron window). */
const COOLDOWN_MS = 44 * 60 * 60 * 1000;

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function normalizeSignupModule(raw: unknown, orgType?: unknown): SignupReminderModule {
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("self-assessment") || s.includes("desk=sa") || s === "sa") {
    return "self-assessment";
  }
  if (s.includes("vat")) return "vat";
  if (s.includes("ct600") || s.includes("corporation")) return "ct600";
  if (s.includes("payroll") || s.includes("paye")) return "payroll";
  if (s.includes("secretarial") || s.includes("companies-house")) {
    return "company-secretarial";
  }
  if (s.includes("practice") || String(orgType ?? "").toLowerCase() === "practice") {
    return "practice";
  }
  return "self-assessment";
}

export function buildAbandonedSignupReminderEmail(opts: {
  firstName?: string | null;
  module: SignupReminderModule;
  appUrl: string;
  nowMs?: number;
}) {
  const name = (opts.firstName ?? "").trim() || "there";
  const base = opts.appUrl.replace(/\/$/, "");
  const promoActive = (opts.nowMs ?? Date.now()) < JAN_2027_PROMO_END_MS;

  if (opts.module === "self-assessment") {
    const ctaHref = `${base}/pricing#self-assessment`;
    const promoLine = promoActive
      ? "Use code NEWYEAR27 at checkout for 50% off before 31 January 2027."
      : "";
    const subject =
      "Continue where you left off — avoid the £100 HMRC Self Assessment penalty";
    const text = `Hi ${name},

You recently created your HydraTax account for Self Assessment, and you're only one step away from getting your 2025–26 tax return filed.

Please remember: non-filing past the 31 January HMRC deadline results in an automatic £100 penalty straight away — even if you owe no tax.

${promoLine ? `${promoLine}\n\n` : ""}Continue where you left off: ${ctaHref}

• Guided step-by-step SA100 entry
• Instant SA302 tax calculation
• Direct submission to HMRC with confirmation receipt

If you have already filed elsewhere or no longer need reminders, simply reply to this email and we'll stop them immediately.

— HydraTax
`;
    const html = `
      <p style="margin:0 0 12px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0f766e;">
        Self Assessment Reminder
      </p>
      <h1 style="margin:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;color:#111827;">
        Continue where you left off
      </h1>
      <p style="margin:0 0 14px 0;">Hi ${escapeHtml(name)},</p>
      <p style="margin:0 0 14px 0;">
        You started setting up your <strong>Self Assessment (SA100)</strong> on HydraTax and are just one step away from filing directly with HMRC.
      </p>
      <div style="margin:18px 0;padding:14px 16px;background-color:#fffbeb;border:1px solid #fcd34d;border-radius:10px;color:#78350f;font-size:14px;">
        <strong>HMRC Late Filing Warning:</strong> Non-filing results in an automatic <strong>£100 penalty straight away</strong> after the 31 January deadline — even if you have no tax to pay.
      </div>
      ${
        promoActive
          ? `<p style="margin:0 0 16px 0;font-size:14px;color:#065f46;background:#ecfdf5;border:1px solid #a7f3d0;padding:10px 14px;border-radius:8px;">
              <strong>New Year 2027 Offer:</strong> Use code <strong style="font-family:monospace;">NEWYEAR27</strong> for <strong>50% off</strong> until 31 January 2027.
            </p>`
          : ""
      }
      <ul style="margin:0 0 20px 0;padding-left:20px;color:#374151;font-size:14px;">
        <li style="margin-bottom:6px;">Guided step-by-step Self Assessment — no accountant needed</li>
        <li style="margin-bottom:6px;">Instant SA302 tax calculation before you submit</li>
        <li>Direct HMRC submission with official confirmation receipt</li>
      </ul>
      <p style="margin:24px 0 8px 0;">
        <a href="${ctaHref}" style="display:inline-block;background-color:#0f766e;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;font-size:15px;">
          Continue my Self Assessment →
        </a>
      </p>
      <p style="margin:18px 0 0 0;font-size:12px;color:#6b7280;">
        Once you unlock your plan, these reminder emails stop automatically.
      </p>
    `;
    return { subject, text, html };
  }

  const labels: Record<
    Exclude<SignupReminderModule, "self-assessment">,
    { title: string; hash: string; penalty: string }
  > = {
    vat: {
      title: "MTD VAT",
      hash: "vat",
      penalty: "Late VAT submissions accrue HMRC penalty points and £200 charges.",
    },
    ct600: {
      title: "Corporation Tax (CT600)",
      hash: "ct600",
      penalty: "Late CT600 returns trigger an automatic £100 HMRC penalty straight away.",
    },
    payroll: {
      title: "PAYE & RTI Payroll",
      hash: "payroll",
      penalty: "Late FPS payroll submissions can trigger monthly HMRC penalties starting at £100.",
    },
    "company-secretarial": {
      title: "Company Secretarial & Companies House",
      hash: "company-secretarial",
      penalty: "Missing Companies House deadlines risks automatic late-filing penalties and strike-off action.",
    },
    practice: {
      title: "HydraTax Practice Desk",
      hash: "practice",
      penalty: "Start your 7-day free trial and manage CT600, MTD VAT, Self Assessment, PAYE and Companies House in one place.",
    },
  };

  const info = labels[opts.module];
  const ctaHref = `${base}/pricing#${info.hash}`;
  const subject = `Continue where you left off with ${info.title} on HydraTax`;
  const text = `Hi ${name},

You created your HydraTax account for ${info.title}, and your desk is ready whenever you want to continue.

${info.penalty}

Continue where you left off: ${ctaHref}

Once you activate your plan, these reminder emails stop automatically.

— HydraTax
`;
  const html = `
    <p style="margin:0 0 12px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0f766e;">
      ${escapeHtml(info.title)}
    </p>
    <h1 style="margin:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;color:#111827;">
      Continue where you left off
    </h1>
    <p style="margin:0 0 14px 0;">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 14px 0;">
      Your HydraTax account is ready for <strong>${escapeHtml(info.title)}</strong>. Pick up right where you left off in under two minutes.
    </p>
    <div style="margin:18px 0;padding:14px 16px;background-color:#fffbeb;border:1px solid #fcd34d;border-radius:10px;color:#78350f;font-size:14px;">
      ${escapeHtml(info.penalty)}
    </div>
    <p style="margin:24px 0 8px 0;">
      <a href="${ctaHref}" style="display:inline-block;background-color:#0f766e;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;font-size:15px;">
        Continue with ${escapeHtml(info.title)} →
      </a>
    </p>
    <p style="margin:18px 0 0 0;font-size:12px;color:#6b7280;">
      Once you unlock your plan, these reminder emails stop automatically.
    </p>
  `;
  return { subject, text, html };
}

/**
 * Send every-other-day abandoned-signup reminder emails (scheduled at 20:15 UTC,
 * i.e. 8:15pm GMT / 9:15pm BST). Automatically stops as soon as the user buys any product.
 */
export async function sendAbandonedSignupReminders(): Promise<SignupReminderResult> {
  const result: SignupReminderResult = {
    checked: 0,
    sent: 0,
    stoppedPurchased: 0,
    skipped: 0,
    errors: [],
  };

  if (!isSupabaseConfigured()) return result;

  const { getSupabaseAdmin } = await import("@/lib/supabase");
  const admin = getSupabaseAdmin();
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    getEnv().NEXT_PUBLIC_APP_URL ||
    "https://hydratax.uk"
  ).replace(/\/$/, "");
  const nowMs = Date.now();

  // Preload all paid practices and paid emails in 2 fast queries so we never email buyers.
  const [{ data: activeSubs }, { data: paidOrders }, { data: memberships }] =
    await Promise.all([
      admin
        .from("practice_subscriptions")
        .select("practice_id, status")
        .in("status", ["active", "trialing"]),
      admin
        .from("checkout_orders")
        .select("practice_id, customer_email, status")
        .in("status", ["paid", "complete", "completed"]),
      admin.from("practice_members").select("user_id, practice_id"),
    ]);

  const paidPracticeIds = new Set<string>();
  for (const row of activeSubs ?? []) {
    if (row.practice_id) paidPracticeIds.add(String(row.practice_id));
  }
  const paidEmails = new Set<string>();
  for (const row of paidOrders ?? []) {
    if (row.practice_id) paidPracticeIds.add(String(row.practice_id));
    if (row.customer_email) {
      paidEmails.add(String(row.customer_email).trim().toLowerCase());
    }
  }

  const userPractices = new Map<string, string[]>();
  for (const m of memberships ?? []) {
    if (!m.user_id || !m.practice_id) continue;
    const uid = String(m.user_id);
    const list = userPractices.get(uid) ?? [];
    list.push(String(m.practice_id));
    userPractices.set(uid, list);
  }

  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      result.errors.push(safeErr(error));
      break;
    }
    const users = data?.users ?? [];
    if (users.length === 0) break;

    for (const u of users) {
      result.checked += 1;
      const email = u.email?.trim().toLowerCase();
      if (!email) {
        result.skipped += 1;
        continue;
      }

      const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
      if (
        meta.hydra_purchased_stop_reminders === true ||
        meta.hydra_reminders_unsubscribed === true
      ) {
        result.skipped += 1;
        continue;
      }

      // Check if user has bought any product
      const pids = userPractices.get(u.id) ?? [];
      const hasPurchased =
        paidEmails.has(email) || pids.some((pid) => paidPracticeIds.has(pid));

      if (hasPurchased) {
        result.stoppedPurchased += 1;
        await admin.auth.admin
          .updateUserById(u.id, {
            user_metadata: {
              ...meta,
              hydra_purchased_stop_reminders: true,
            },
          })
          .catch(() => {});
        continue;
      }

      // Wait at least 20h after signup before sending the first reminder
      const createdAtMs = u.created_at ? Date.parse(u.created_at) : 0;
      if (!createdAtMs || nowMs - createdAtMs < MIN_AGE_MS) {
        result.skipped += 1;
        continue;
      }

      // Every-other-day cooldown (44h)
      const lastSentMs =
        typeof meta.hydra_last_reminder_at === "string"
          ? Date.parse(meta.hydra_last_reminder_at)
          : 0;
      if (lastSentMs && nowMs - lastSentMs < COOLDOWN_MS) {
        result.skipped += 1;
        continue;
      }

      const mod = normalizeSignupModule(
        meta.hydra_signup_module ?? meta.signup_next ?? meta.hydra_signup_next,
        meta.org_type,
      );
      const content = buildAbandonedSignupReminderEmail({
        firstName:
          typeof meta.first_name === "string" ? meta.first_name : null,
        module: mod,
        appUrl,
        nowMs,
      });

      try {
        await sendTransactionalEmail({
          to: email,
          subject: content.subject,
          text: content.text,
          html: content.html,
        });
        const prevCount =
          typeof meta.hydra_reminder_count === "number"
            ? meta.hydra_reminder_count
            : 0;
        await admin.auth.admin.updateUserById(u.id, {
          user_metadata: {
            ...meta,
            hydra_last_reminder_at: new Date(nowMs).toISOString(),
            hydra_reminder_count: prevCount + 1,
          },
        });
        result.sent += 1;
      } catch (err) {
        result.errors.push(`${u.id}: ${safeErr(err)}`);
      }
    }

    if (users.length < perPage) break;
    page += 1;
  }

  return result;
}
