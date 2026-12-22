"use client";

import { useEffect, useState, useTransition } from "react";
import type {
  AgentAuthServiceKey,
  AgentAuthorisationRecord,
} from "@/lib/desk-profile";
import {
  getModuleHmrcAccountInfo,
  refreshAgentAuthorisationStatus,
  requestAgentAuthorisation,
  setAgentAuthorisationManualStatus,
  type ModuleHmrcAccountInfo,
} from "@/server/actions/agent-authorisation";
import { UkDateField } from "@/components/forms/uk-date-field";
import { ActionToast } from "@/components/ui/action-toast";

const ARN_STORAGE_KEY = "hydratax_hmrc_agent_arn";
const VAT_REG_PREFIX = "hydratax_vat_reg_date_";

const SERVICE_TITLE: Record<AgentAuthServiceKey, string> = {
  mtd_vat: "VAT",
  mtd_it: "Self Assessment",
  corporation_tax: "Corporation Tax",
  paye: "PAYE",
};

function gbp(n: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(n);
}

/**
 * Per-module HMRC authorisation button shown on VAT, Payroll, CT600, and SA
 * pages for a client.
 * - Not authorised → "Get authorised" (opens authorisation flow)
 * - Authorised → "Authorised" (opens HMRC balance / overdue payments panel)
 */
export function ModuleAuthorisationButton({
  clientId,
  service,
  record: initialRecord,
  vrn,
  nino,
  postcode,
}: {
  clientId: string;
  service: AgentAuthServiceKey;
  record?: AgentAuthorisationRecord | null;
  vrn?: string | null;
  nino?: string | null;
  postcode?: string | null;
}) {
  const [record, setRecord] = useState<AgentAuthorisationRecord | null>(
    initialRecord ?? null,
  );
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<ModuleHmrcAccountInfo | null>(null);
  const [arn, setArn] = useState("");
  const [vatRegDate, setVatRegDate] = useState("");
  const [postcodeFact, setPostcodeFact] = useState(postcode ?? "");
  const [toast, setToast] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const isAuthorised = record?.status === "authorised";
  const isPending = record?.status === "pending";
  const isMtd = service === "mtd_vat" || service === "mtd_it";
  const title = SERVICE_TITLE[service];

  useEffect(() => {
    try {
      setArn(localStorage.getItem(ARN_STORAGE_KEY) ?? "");
      setVatRegDate(localStorage.getItem(`${VAT_REG_PREFIX}${clientId}`) ?? "");
    } catch {
      /* ignore */
    }
  }, [clientId]);

  function loadAccountInfo() {
    start(async () => {
      try {
        const res = await getModuleHmrcAccountInfo({ clientId, service });
        setInfo(res);
      } catch {
        /* ignore */
      }
    });
  }

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next && isAuthorised && !info) {
      loadAccountInfo();
    }
  }

  function handleRequestAuth() {
    start(async () => {
      try {
        if (arn.trim()) {
          try {
            localStorage.setItem(ARN_STORAGE_KEY, arn.trim());
            if (vatRegDate) {
              localStorage.setItem(`${VAT_REG_PREFIX}${clientId}`, vatRegDate);
            }
          } catch {
            /* ignore */
          }
        }
        const res = await requestAgentAuthorisation({
          clientId,
          service,
          agentArn: arn.trim() || undefined,
          knownFact:
            service === "mtd_vat"
              ? vatRegDate || undefined
              : service === "mtd_it"
                ? postcodeFact.trim() || undefined
                : undefined,
        });
        if (res.record) setRecord(res.record);
        setToast(`Authorisation request updated for ${title}.`);
      } catch {
        /* ignore per desk UI rules */
      }
    });
  }

  function handleRefreshStatus() {
    start(async () => {
      try {
        const res = await refreshAgentAuthorisationStatus({
          clientId,
          service,
          agentArn: arn.trim() || undefined,
        });
        if (res.record) {
          setRecord(res.record);
          if (res.record.status === "authorised") {
            setToast(`${title} is authorised.`);
            loadAccountInfo();
          }
        }
      } catch {
        /* ignore */
      }
    });
  }

  function handleMarkAuthorised() {
    start(async () => {
      try {
        const updated = await setAgentAuthorisationManualStatus({
          clientId,
          service,
          status: "authorised",
        });
        setRecord(updated);
        setToast(`${title} marked as authorised.`);
        loadAccountInfo();
      } catch {
        /* ignore */
      }
    });
  }

  return (
    <div className="space-y-2">
      <ActionToast message={toast} onClose={() => setToast(null)} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleToggle}
          className={
            isAuthorised
              ? "inline-flex items-center gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              : isPending
                ? "inline-flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                : "inline-flex items-center gap-2 rounded-lg border border-sea/40 bg-sea/5 px-3 py-1.5 text-xs font-semibold text-sea hover:bg-sea/10"
          }
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              isAuthorised
                ? "bg-emerald-600"
                : isPending
                  ? "bg-amber-500"
                  : "bg-sea"
            }`}
          />
          <span>
            {isAuthorised
              ? "Authorised"
              : isPending
                ? "Authorisation pending"
                : "Get authorised"}
          </span>
        </button>
      </div>

      {open ? (
        <div className="panel space-y-4 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <div>
              <p className="font-semibold text-ink">
                HMRC {title} —{" "}
                {isAuthorised
                  ? "Authorised"
                  : isPending
                    ? "Pending"
                    : "Not authorised"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-ink-soft hover:text-ink"
            >
              Close
            </button>
          </div>

          {isAuthorised ? (
            <div className="space-y-4">
              {pending && !info ? (
                <p className="text-xs text-ink-soft">
                  Checking HMRC account…
                </p>
              ) : info ? (
                <>
                  {info.source === "hmrc_live" ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-line bg-paper/50 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                          Account balance
                        </p>
                        <p className="figures mt-1 text-xl font-bold text-ink">
                          {gbp(info.balancePounds ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-line bg-paper/50 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                          Overdue payments
                        </p>
                        <p
                          className={`figures mt-1 text-xl font-bold ${
                            (info.overduePounds ?? 0) > 0
                              ? "text-danger"
                              : "text-emerald-700"
                          }`}
                        >
                          {gbp(info.overduePounds ?? 0)}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {info.liabilities.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                        Liabilities
                      </p>
                      <ul className="divide-y divide-line rounded-lg border border-line bg-white text-xs">
                        {info.liabilities.map((l, idx) => (
                          <li
                            key={idx}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                          >
                            <span>
                              <strong className="text-ink">{l.type}</strong>
                              {l.period ? ` · ${l.period}` : ""}
                              {l.due ? ` · Due ${l.due}` : ""}
                              {l.overdue ? (
                                <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800">
                                  Overdue
                                </span>
                              ) : null}
                            </span>
                            <span className="figures font-semibold text-ink">
                              {gbp(l.outstandingAmount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {info.payments.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                        Recent payments
                      </p>
                      <ul className="divide-y divide-line rounded-lg border border-line bg-white text-xs">
                        {info.payments.slice(0, 6).map((p, idx) => (
                          <li
                            key={idx}
                            className="flex items-center justify-between px-3 py-2"
                          >
                            <span className="text-ink-soft">
                              {p.received ?? "Payment received"}
                            </span>
                            <span className="figures font-semibold text-emerald-700">
                              {gbp(p.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <p className="text-xs text-ink-soft">{info.note}</p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary text-xs"
                      disabled={pending}
                      onClick={loadAccountInfo}
                    >
                      {pending ? "Refreshing…" : "Refresh HMRC balance"}
                    </button>
                    <a
                      href={info.portalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-primary text-xs"
                    >
                      {info.portalLabel} ↗
                    </a>
                  </div>
                </>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              {isMtd ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-ink">
                    Agent Reference Number (ARN)
                    <input
                      type="text"
                      className="input mt-1 text-xs font-normal"
                      placeholder="e.g. AARN1234567"
                      value={arn}
                      onChange={(e) => setArn(e.target.value)}
                    />
                  </label>
                  {service === "mtd_vat" ? (
                    <label className="block text-xs font-semibold text-ink">
                      VAT registration date
                      <div className="mt-1">
                        <UkDateField
                          name="vatRegDate"
                          value={vatRegDate}
                          onChange={setVatRegDate}
                        />
                      </div>
                    </label>
                  ) : (
                    <label className="block text-xs font-semibold text-ink">
                      Client postcode
                      <input
                        type="text"
                        className="input mt-1 text-xs font-normal"
                        placeholder="e.g. SW1A 1AA"
                        value={postcodeFact}
                        onChange={(e) => setPostcodeFact(e.target.value)}
                      />
                    </label>
                  )}
                </div>
              ) : (
                <p className="text-xs text-ink-soft">
                  Request {title} authorisation via HMRC Online Agent
                  Authorisation, then mark it as authorised below.
                </p>
              )}

              {record?.clientActionUrl ? (
                <p className="text-xs text-ink-soft">
                  Client approval link:{" "}
                  <a
                    href={record.clientActionUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-sea underline"
                  >
                    {record.clientActionUrl}
                  </a>
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {isMtd ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary text-xs"
                      disabled={
                        pending ||
                        !arn.trim() ||
                        (service === "mtd_vat" ? !vrn : !nino)
                      }
                      onClick={handleRequestAuth}
                    >
                      {pending ? "Requesting…" : "Request authorisation"}
                    </button>
                    {isPending ? (
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        disabled={pending}
                        onClick={handleRefreshStatus}
                      >
                        Refresh status
                      </button>
                    ) : null}
                  </>
                ) : (
                  <a
                    href="https://www.gov.uk/guidance/how-to-use-the-online-agent-authorisation-to-get-authorised-as-a-tax-agent"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary text-xs"
                  >
                    Open HMRC Online Agent Authorisation ↗
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  disabled={pending}
                  onClick={handleMarkAuthorised}
                >
                  Mark authorised
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
