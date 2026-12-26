"use client";

import { useState, type ComponentProps } from "react";
import { ClientsList, type ClientListItem } from "@/components/clients-list";
import { SaDirectorsList } from "@/components/sa-directors-list";
import { CLIENT_SEARCH_PLACEHOLDER } from "@/lib/client-search";

type SaDirectorsProps = ComponentProps<typeof SaDirectorsList>;

/** One search box over every client and Self Assessment person on the account. */
export function AllClientsSearch({
  directors,
  soleTraders,
  companies,
  companyOpenPath = "",
}: {
  directors: SaDirectorsProps["directors"];
  soleTraders: SaDirectorsProps["soleTraders"];
  companies: ClientListItem[];
  companyOpenPath?: ComponentProps<typeof ClientsList>["openPath"];
}) {
  const [query, setQuery] = useState("");
  const hasPeople = directors.length > 0 || soleTraders.length > 0;

  return (
    <div className="space-y-5">
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={CLIENT_SEARCH_PLACEHOLDER}
        className="input max-w-md"
        autoComplete="off"
      />

      {hasPeople ? (
        <SaDirectorsList
          directors={directors}
          soleTraders={soleTraders}
          externalQuery={query}
          hideControls
        />
      ) : null}

      {companies.length > 0 ? (
        <ClientsList
          clients={companies}
          openPath={companyOpenPath}
          externalQuery={query}
          hideControls
        />
      ) : null}
    </div>
  );
}
