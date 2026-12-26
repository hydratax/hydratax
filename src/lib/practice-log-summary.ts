const ACTION_LABELS: Record<string, string> = {
  "client.create": "Client added",
  "client.update": "Client updated",
  "client.delete": "Client removed",
  "client.work_stage": "Client stage changed",
  "client.email.send": "Email sent",
  "client.data_export": "Client data exported",
  "client.erase_requested": "Client erasure requested",
  "client.erased": "Client erased",
  "client.employer.enable": "Payroll switched on",
  "sa.taxpayer.create": "Self Assessment person added",
  "sa.taxpayer.update": "Self Assessment person updated",
  "sa.taxpayer.delete": "Self Assessment person removed",
  "sa.taxpayer.incomes": "Self Assessment income updated",
  "sa.taxpayer.sync_ch": "Companies House officers synced",
  "sa.prepare": "Self Assessment prepared",
  "sa100.draft.save": "Self Assessment draft saved",
  "sa100.amendment.created": "Self Assessment amendment started",
  "sa100.return.delete": "Self Assessment return deleted",
  "sa100.submit": "Self Assessment submitted",
  "sa100.submit.demo": "Self Assessment submitted",
  "sa100.sa302.upload": "SA302 uploaded",
  "sa100.submitted.upload": "Submitted return uploaded",
  "sa800.draft.save": "Partnership return draft saved",
  "sa800.draft.delete": "Partnership return draft deleted",
  "sa800.submit.demo": "Partnership return submitted",
  "hmrc.sa100.submit": "Self Assessment filed with HMRC",
  "hmrc.sa100.submit.demo": "Self Assessment filed with HMRC",
  "hmrc.sa100.submit.error": "Self Assessment filing failed",
  "vat.prepare": "VAT return prepared",
  "vat.prepare.manual": "VAT return prepared",
  "vat.amendment.created": "VAT amendment started",
  "vat.boxes.drafted_from_statements": "VAT boxes drafted from statements",
  "vat.boxes.pulled_from_books": "VAT boxes pulled from books",
  "vat.hmrc_connect.prepare": "VAT connection prepared",
  "hmrc.vat.submit": "VAT return filed with HMRC",
  "hmrc.vat.submit.demo": "VAT return filed with HMRC",
  "hmrc.vat.obligations": "VAT obligations checked",
  "ct600.prepare": "Corporation Tax return prepared",
  "hmrc.ct600.submit.demo": "Corporation Tax return filed",
  "ledger.create": "Books entry added",
  "ledger.loan_create": "Loan added",
  "ledger.loan_update": "Loan updated",
  "ledger.debtor_create": "Debtor added",
  "ledger.debtor_update": "Debtor updated",
  "ledger.creditor_create": "Creditor added",
  "ledger.creditor_update": "Creditor updated",
  "accounts_comparatives.save": "Prior-year figures saved",
  "trial_balance.upload": "Trial balance uploaded",
  "trial_balance.map": "Trial balance mapped",
  "bank.statement.imported": "Bank statement imported",
  "bank.manual_transaction": "Bank transaction added",
  "bank.connect.requested": "Bank connection requested",
  "document.upload": "Document uploaded",
  "document.copy": "Document copied",
  "document.email_inbound": "Document received by email",
  "invoice.created": "Invoice created",
  "invoice.emailed": "Invoice emailed",
  "employee.create": "Employee added",
  "employee.update": "Employee updated",
  "employee.leaver": "Employee marked as a leaver",
  "employee.csv_import": "Employees imported",
  "payroll.run.finalise": "Payroll run finalised",
  "payroll.run.amend_draft": "Payroll draft amended",
  "payroll.payslip.reverse": "Payslip reversed",
  "payroll.timesheet.import": "Timesheet imported",
  "payroll.pack.password.save": "Payroll pack password saved",
  "payroll.pack.send": "Payroll pack sent",
  "payroll.settings.update": "Payroll settings updated",
  "billing.promo_created": "Promo code created",
  "billing.promo_deactivated": "Promo code switched off",
  "billing.checkout_completed": "Payment completed",
  "team.member_added": "Team member added",
  "team.member_invited": "Team member invited",
  "portal.link_created": "Client portal link created",
  "portal.opened": "Client portal opened",
  "portal.sign_request_created": "Signature requested",
  "portal.sign_completed": "Document signed",
  "portal.sign_declined": "Signature declined",
  "hmrc.agent_auth.request": "HMRC agent authorisation requested",
  "hmrc.agent_auth.manual_status": "HMRC agent status updated",
  "hmrc.gateway.credentials.clear": "HMRC login removed",
  "hmrc.disconnect": "HMRC disconnected",
  "hmrc.itsa.periodic": "Income Tax update filed",
  "hmrc.itsa.periodic.demo": "Income Tax update filed",
  "forms.created": "Form created",
  "forms.amended": "Form amended",
  "forms.link_sent": "Form link sent",
  "forms.opened": "Form opened",
  "forms.submitted": "Form submitted",
  "forms.standards_seeded": "Standard forms added",
  "letters.created": "Letter created",
  "letters.amended": "Letter amended",
  "letters.sent": "Letter sent",
  "letterhead.updated": "Practice branding updated",
  "ch.request.create": "Companies House filing started",
  "ch.request.paid": "Companies House filing paid",
  "ch.request.submitted": "Companies House filing submitted",
  "support.ticket": "Support ticket raised",
  "time_entry.created": "Time recorded",
  "time_entry.billed": "Time billed",
  "document_password_policy.updated": "Document password rules updated",
};

const TYPE_LABELS: Record<string, string> = {
  promo_code: "Promo code",
  accounts_pack: "Accounts",
  accounts_comparatives: "Accounts",
  sa_taxpayer: "Self Assessment",
  sa100_return: "Self Assessment",
  sa800_return: "Partnership",
  vat_return: "VAT",
  ct600_return: "Corporation Tax",
  client: "Client",
  email: "Email",
  letter: "Letter",
  document: "Document",
  invoice: "Invoice",
  employee: "Payroll",
  bank_transaction: "Bank",
  bank_connection: "Bank",
  portal: "Client portal",
  portal_sign: "Signature",
  team_member: "Team",
  team_invite: "Team",
  ticket: "Support",
  ch_request: "Companies House",
  hmrc_connection: "HMRC",
  agent_authorisation: "HMRC",
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function detailRecord(detail: unknown): Record<string, unknown> | null {
  return detail && typeof detail === "object"
    ? (detail as Record<string, unknown>)
    : null;
}

function humanizeAction(action: string): string {
  const words = action.replace(/[._]+/g, " ").trim();
  if (!words) return "Activity";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function practiceLogTypeLabel(entityType: string): string {
  return TYPE_LABELS[entityType] ?? humanizeAction(entityType);
}

export function describePracticeLog(
  action: string,
  entityType: string,
  detail: unknown,
): { summary: string; detail: string | null } {
  const d = detailRecord(detail);
  const label = ACTION_LABELS[action] ?? humanizeAction(action || entityType);
  const specifics = [
    text(d?.code),
    text(d?.fullName),
    text(d?.name),
    text(d?.summary),
    text(d?.subject),
    text(d?.title),
    text(d?.filename),
    text(d?.invoiceNumber),
    text(d?.email),
    text(d?.taxYear),
    text(d?.periodKey),
    text(d?.stage),
    typeof d?.count === "number" ? `${d.count} transactions` : null,
    typeof d?.percentOff === "number" ? `${d.percentOff}% off` : null,
  ].filter((value, index, all): value is string => Boolean(value) && all.indexOf(value) === index);

  const summary = specifics.length ? `${label}: ${specifics[0]}` : label;
  const extra = specifics.slice(1).join(" · ");
  return { summary, detail: extra || null };
}

export function practiceLogActorLabel(
  actorId: string | null | undefined,
  labels: Map<string, string>,
): string | null {
  if (!actorId) return null;
  if (actorId === "client-portal") return "Client portal";
  if (actorId.startsWith("system:")) return "HydraTax";
  return labels.get(actorId) ?? null;
}
