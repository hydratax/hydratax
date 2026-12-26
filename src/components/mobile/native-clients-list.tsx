"use client";

import { useState, type ComponentProps } from "react";
import { ClientsList, type ClientListItem } from "@/components/clients-list";
import { SaDirectorsList } from "@/components/sa-directors-list";
import { CLIENT_SEARCH_PLACEHOLDER } from "@/lib/client-search";

type SaDirectorsProps = ComponentProps<typeof SaDirectorsList>;

/**
 * Native app Clients tab: preserves the exact card presentation of
 * SaDirectorsList and ClientsList, removes all filter pills/bars, and
 * provides ONE unified search bar for all clients.
 */
export function NativeClientsCardsView({
  directors,
  soleTraders,
  companies,
}: {
  directors: SaDirectorsProps["directors"];
  soleTraders: SaDirectorsProps["soleTraders"];
  companies: ClientListItem[];
}) {
  const [query, setQuery] = useState("");
  const hasPeople = directors.length > 0 || soleTraders.length > 0;

  return (
    <div className="space-y-5">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={CLIENT_SEARCH_PLACEHOLDER}
        className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-[16px] text-ink shadow-sm placeholder:text-ink-soft focus:border-sea focus:outline-none focus:ring-2 focus:ring-sea/20"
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
          openPath="/corporation-tax"
          externalQuery={query}
          hideControls
        />
      ) : null}
    </div>
  );
}
