"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/server/actions/clients";
import { OrgChTypeahead } from "@/components/forms/org-ch-typeahead";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { AddressFields } from "@/components/forms/address-fields";
import { UkDateField } from "@/components/forms/uk-date-field";
import { addressIdentityComplete } from "@/lib/address-parts";
import { looksLikeCompanyNumber } from "@/lib/company-number";
import { AbbrInfo } from "@/components/desk/abbr-info";
import { isNativeAppClient } from "@/lib/native-app";

function isPlanClientLimitError(message: string | null): boolean {
  if (!message) return false;
  return /plan allows|upgrade on pricing/i.test(message);
}

export function CreateClientForm({
  desk = "all",
  singleUser = false,
  defaultVat = true,
  defaultEmployer = false,
  defaultContactEmail = null,
}: {
  desk?: "sa" | "vat" | "payroll" | "all";
  singleUser?: boolean;
  defaultVat?: boolean;
  defaultEmployer?: boolean;
  /** Prefill from the signed-in account email — editable. */
  defaultContactEmail?: string | null;
} = {}) {
  const isSaOnly = desk === "sa";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<
    "sole_trader" | "limited_company" | "partnership"
  >(isSaOnly ? "sole_trader" : "limited_company");
  const [vatRegistered, setVatRegistered] = useState(isSaOnly ? false : defaultVat);
  const [vatRegDate, setVatRegDate] = useState("");
  const [payeRegistered, setPayeRegistered] = useState(
    isSaOnly ? false : defaultEmployer,
  );

  const isLtd = !isSaOnly && type === "limited_company";
  const entityLabel = singleUser ? "Filer" : "Client";
  const entityLower = singleUser ? "filer" : "client";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        const address = String(fd.get("address") || "");
        if (!addressIdentityComplete(address)) {
          setError("Street address and postcode are required.");
          return;
        }
        const rawUtr = String(fd.get("utr") || "").trim();
        const rawNino = String(fd.get("nino") || "").trim();
        if (isSaOnly && (!rawUtr || !rawNino)) {
          setError(
            "Personal UTR and National Insurance number (NINO) are required.",
          );
          return;
        }
        start(async () => {
          try {
            const orgSearch = String(fd.get("orgSearch") ?? "").trim();
            const picked = String(fd.get("companyNumber") ?? "").trim();
            const fromParen = orgSearch.match(/\(([A-Z0-9]{2,8})\)\s*$/i)?.[1];
            const bareNumber = looksLikeCompanyNumber(orgSearch)
              ? orgSearch
              : "";
            const companyNumber = isLtd
              ? picked || fromParen || bareNumber || undefined
              : String(fd.get("companyNumber") || "") || undefined;

            const name = isLtd
              ? orgSearch.replace(/\s*\([A-Z0-9]+\)\s*$/i, "").trim() ||
                companyNumber ||
                "Limited company"
              : String(fd.get("name") || "");

            const client = await createClient({
              name,
              type,
              companyNumber,
              utr: String(fd.get("utr") || "") || undefined,
              vrn: vatRegistered
                ? String(fd.get("vrn") || "") || undefined
                : undefined,
              vatRegistrationDate: vatRegistered
                ? vatRegDate || undefined
                : undefined,
              nino: String(fd.get("nino") || "") || undefined,
              payeRef: payeRegistered
                ? String(fd.get("payeRef") || "") || undefined
                : undefined,
              accountsOfficeRef: payeRegistered
                ? String(fd.get("accountsOfficeRef") || "") || undefined
                : undefined,
              address,
              contactEmail: String(fd.get("contactEmail") || "") || undefined,
              contactPhone: String(fd.get("contactPhone") || "") || undefined,
              isEmployer: isSaOnly ? false : payeRegistered,
              isVatRegistered: isSaOnly ? false : vatRegistered,
            });
            router.push(
              isSaOnly ? `/clients/${client.id}/self-assessment` : `/clients/${client.id}`,
            );
          } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to create");
          }
        });
      }}
    >
      {!isSaOnly ? (
        <div>
          <label className="label" htmlFor="type">
            Type
          </label>
          <select
            id="type"
            className="input"
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
          >
            <option value="limited_company">Limited company</option>
            <option value="sole_trader">Sole trader</option>
            <option value="partnership">Partnership</option>
          </select>
        </div>
      ) : null}

      {isLtd ? (
        <div>
          <label className="label">Company</label>
          <OrgChTypeahead
            key="ltd-search"
            name="orgSearch"
            placeholder="Search company name or number…"
            required
            enabled
          />
        </div>
      ) : (
        <div>
          <label className="label" htmlFor="name">
            {isSaOnly ? "Full name" : `${entityLabel} name`}
          </label>
          <input
            id="name"
            name="name"
            className="input"
            placeholder={isSaOnly ? "e.g. Alex Smith" : undefined}
            required
          />
        </div>
      )}

      <div>
        <p className="label">Address *</p>
        <div className="mt-1.5">
          <AddressFields name="address" required />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label inline-flex items-center gap-1" htmlFor="utr">
            {isSaOnly ? "Personal UTR *" : "UTR"}
            <AbbrInfo code="UTR" />
          </label>
          <input
            id="utr"
            name="utr"
            className="input"
            placeholder={isSaOnly ? "10-digit Personal UTR" : undefined}
            required={isSaOnly}
          />
        </div>
        <div>
          <label className="label inline-flex items-center gap-1" htmlFor="nino">
            {isSaOnly ? "National Insurance number (NINO) *" : "NINO"}
            <AbbrInfo code="NINO" />
          </label>
          <input
            id="nino"
            name="nino"
            className="input"
            placeholder={isSaOnly ? "e.g. QQ 12 34 56 C" : undefined}
            required={isSaOnly}
          />
        </div>
        <div>
          <label className="label" htmlFor="contactEmail">
            {isSaOnly && singleUser ? "Your email" : `${entityLabel} email`}
          </label>
          <input
            id="contactEmail"
            name="contactEmail"
            type="email"
            className="input"
            defaultValue={defaultContactEmail ?? ""}
            placeholder={
              singleUser ? "you@example.com" : "client@firm.co.uk"
            }
          />
          {defaultContactEmail ? (
            <p className="mt-1 text-xs text-ink-soft">
              {singleUser
                ? "Prefills your account email — change if needed."
                : `Prefills your account email — change if the ${entityLower} uses a different address.`}
            </p>
          ) : null}
        </div>
        <div>
          <label className="label" htmlFor="contactPhone">
            {isSaOnly && singleUser ? "Your phone" : `${entityLabel} phone`}
          </label>
          <input
            id="contactPhone"
            name="contactPhone"
            type="tel"
            className="input"
            placeholder="07…"
          />
        </div>
      </div>

      {!isSaOnly ? (
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="isVatRegistered"
              checked={vatRegistered}
              onChange={(e) => setVatRegistered(e.target.checked)}
            />
            <span className="inline-flex items-center gap-1">
              VAT registered
              <AbbrInfo code="VAT" />
            </span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="isEmployer"
              checked={payeRegistered}
              onChange={(e) => setPayeRegistered(e.target.checked)}
            />
            <span className="inline-flex items-center gap-1">
              PAYE registered
              <AbbrInfo code="PAYE" />
            </span>
          </label>
        </div>
      ) : null}

      {(vatRegistered || payeRegistered) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {vatRegistered ? (
            <>
              <div>
                <label
                  className="label inline-flex items-center gap-1"
                  htmlFor="vrn"
                >
                  VAT registration number
                  <AbbrInfo code="VRN" />
                </label>
                <input
                  id="vrn"
                  name="vrn"
                  className="input"
                  placeholder="GB…"
                />
              </div>
              <div>
                <label className="label" htmlFor="vatRegistrationDate">
                  VAT registration date
                </label>
                <UkDateField
                  id="vatRegistrationDate"
                  className="input mt-1.5"
                  value={vatRegDate}
                  onChange={setVatRegDate}
                />
              </div>
            </>
          ) : null}
          {payeRegistered ? (
            <>
              <div>
                <label
                  className="label inline-flex items-center gap-1"
                  htmlFor="payeRef"
                >
                  PAYE reference number
                  <AbbrInfo code="PAYE" />
                </label>
                <input
                  id="payeRef"
                  name="payeRef"
                  className="input"
                  placeholder="123/AB456"
                />
              </div>
              <div>
                <label className="label" htmlFor="accountsOfficeRef">
                  Accounts Office reference
                </label>
                <input
                  id="accountsOfficeRef"
                  name="accountsOfficeRef"
                  className="input"
                />
              </div>
            </>
          ) : null}
        </div>
      )}

      <FormErrorBanner
        error={error}
        title={
          isPlanClientLimitError(error) ? "Plan limit reached" : undefined
        }
      >
        {isPlanClientLimitError(error) ? (
          <p className="mt-2 text-sm">
            <Link
              href={isNativeAppClient() ? "/subscribe" : "/pricing"}
              className="font-semibold text-sea underline hover:no-underline"
            >
              {isNativeAppClient() ? "View plans" : "View pricing plans"}
            </Link>{" "}
            to upgrade and add more clients.
          </p>
        ) : null}
      </FormErrorBanner>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending
          ? isLtd
            ? "Looking up Companies House…"
            : "Saving…"
          : isSaOnly && singleUser
            ? "Save & continue to Self Assessment"
            : isSaOnly
              ? "Add Self Assessment filer"
              : singleUser
                ? "Create filer"
                : "Create client"}
      </button>
    </form>
  );
}
