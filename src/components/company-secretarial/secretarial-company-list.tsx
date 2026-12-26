"use client";

import { useMemo, useState } from "react";
import { SecretarialCompanyCard } from "@/components/company-secretarial/secretarial-company-card";
import {
  CLIENT_SEARCH_PLACEHOLDER,
  matchesClientSearch,
  type ClientSearchFields,
} from "@/lib/client-search";

export type SecretarialCompanyListItem = {
  href: string;
  name: string;
  companyNumber: string | null;
  status: string | null;
  addressSnippet: string | null;
  confirmationDue: string | null;
  utr?: string | null;
  nino?: string | null;
  contactPhone?: string | null;
  search?: ClientSearchFields;
};

function matchesCompanySearch(
  company: SecretarialCompanyListItem,
  query: string,
): boolean {
  return matchesClientSearch(query, {
    name: company.name,
    utr: company.utr,
    nino: company.nino,
    phone: company.contactPhone,
    dateOfBirths: company.search?.dateOfBirths,
    utrs: company.search?.utrs,
    ninos: company.search?.ninos,
    phones: company.search?.phones,
    extra: [
      company.companyNumber,
      company.status,
      company.addressSnippet,
      ...(company.search?.extra ?? []),
    ],
  });
}

export function SecretarialCompanyList({
  companies,
}: {
  companies: SecretarialCompanyListItem[];
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(
    () => companies.filter((c) => matchesCompanySearch(c, query)),
    [companies, query],
  );

  return (
    <div className="space-y-5">
      <label className="block max-w-xl">
        <span className="sr-only">Search companies</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={CLIENT_SEARCH_PLACEHOLDER}
          className="input w-full"
          autoComplete="off"
        />
      </label>

      {filtered.length === 0 ? (
        <div className="panel p-8 text-center">
          <p className="display text-2xl text-ink">No matching companies</p>
          <p className="mt-2 text-ink-soft">
            Try another name or company number.
          </p>
        </div>
      ) : (
        <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <SecretarialCompanyCard
              key={c.href}
              href={c.href}
              name={c.name}
              companyNumber={c.companyNumber}
              status={c.status}
              addressSnippet={c.addressSnippet}
              confirmationDue={c.confirmationDue}
            />
          ))}
        </div>
      )}
    </div>
  );
}
