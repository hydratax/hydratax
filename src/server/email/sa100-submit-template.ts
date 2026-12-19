import { escapeHtml } from "@/lib/html-escape";

export function sa100SubmitEmailContent(opts: {
  taxpayerName: string;
  taxYear: string;
  utr: string;
  accepted: boolean;
  correlationId?: string | null;
  errorMessage?: string | null;
  demo?: boolean;
  clientId: string;
  appUrl: string;
  amountDue?: number;
  refundDue?: number;
}) {
  const deskUrl = `${opts.appUrl}/clients/${opts.clientId}/self-assessment`;
  const statusLabel = opts.accepted ? "accepted by HMRC" : "not accepted";
  const subject = opts.accepted
    ? `Self Assessment accepted — ${opts.taxpayerName} (${opts.taxYear})`
    : `Self Assessment submission failed — ${opts.taxpayerName} (${opts.taxYear})`;

  const demoNote = opts.demo
    ? "\nThis was a demo submission — no return was sent to HMRC.\n"
    : "";

  const correlationBlock = opts.correlationId
    ? `\nSubmission number: ${opts.correlationId}\n`
    : "";

  const errorBlock =
    !opts.accepted && opts.errorMessage
      ? `\nReason: ${opts.errorMessage}\n`
      : "";

  const text = `The Self Assessment return (SA100) for ${opts.taxpayerName} (${opts.taxYear}) has been ${statusLabel}.

Taxpayer: ${opts.taxpayerName}
Personal UTR: ${opts.utr}
Tax year: ${opts.taxYear}${demoNote}${correlationBlock}${errorBlock}
Open the Self Assessment desk to review the return:
${deskUrl}

— HydraTax
${opts.appUrl}`;

  const statusColour = opts.accepted ? "#0f766e" : "#b91c1c";
  const statusHeading = opts.accepted
    ? "Self Assessment return accepted"
    : "Self Assessment return not accepted";

  const html = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;color:#0a0a0a;line-height:1.5;max-width:560px;margin:0 auto;padding:24px;">
  <p style="font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:#0f766e;font-weight:700;">HydraTax</p>
  <h1 style="font-size:26px;margin:8px 0 16px;color:${statusColour};">${statusHeading}</h1>
  <p>SA100 for <strong>${escapeHtml(opts.taxpayerName)}</strong> (${escapeHtml(opts.taxYear)}) has been <strong>${statusLabel}</strong>.</p>
  <table style="font-size:14px;color:#3a4248;margin:16px 0;border-collapse:collapse;">
    <tr><td style="padding:4px 12px 4px 0;">Personal UTR</td><td><strong>${escapeHtml(opts.utr)}</strong></td></tr>
    <tr><td style="padding:4px 12px 4px 0;">Tax year</td><td><strong>${escapeHtml(opts.taxYear)}</strong></td></tr>
    ${
      opts.correlationId
        ? `<tr><td style="padding:4px 12px 4px 0;">Submission number</td><td><strong>${escapeHtml(opts.correlationId)}</strong></td></tr>`
        : ""
    }
  </table>
  ${opts.demo ? `<p style="font-size:14px;color:#3a4248;">Demo mode — no return was sent to HMRC.</p>` : ""}
  ${!opts.accepted && opts.errorMessage ? `<p style="font-size:14px;color:#b91c1c;">${escapeHtml(opts.errorMessage)}</p>` : ""}
  <p style="margin-top:24px;"><a href="${deskUrl}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:600;">Open Self Assessment desk</a></p>
</body></html>`;

  return { subject, text, html };
}
