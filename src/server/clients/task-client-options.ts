import {
  taxpayerSearchFields,
  type ClientSearchOption,
} from "@/lib/client-search";
import type { ClientRecord } from "@/server/actions/clients";
import { loadSaDeskRows } from "@/server/sa/load-sa-desk-rows";

function typeLabel(type: ClientRecord["type"]): string {
  if (type === "limited_company") return "Limited company";
  if (type === "partnership") return "Partnership";
  return "Sole trader";
}

/** Every practice client, plus Self Assessment people who are not already a client row. */
export async function listTaskClientOptions(
  clients: ClientRecord[],
): Promise<ClientSearchOption[]> {
  const options: ClientSearchOption[] = clients.map((client) => {
    const taxpayers = client.deskProfile?.saTaxpayers ?? [];
    const person = taxpayerSearchFields(taxpayers);
    return {
      key: `client:${client.id}`,
      id: client.id,
      name: client.name,
      detail: typeLabel(client.type),
      search: {
        name: client.name,
        utr: client.utr,
        nino: client.nino,
        phone: client.contactPhone,
        dateOfBirths: person.dateOfBirths,
        utrs: person.utrs,
        ninos: person.ninos,
        phones: person.phones,
        extra: [
          client.companyNumber,
          client.vrn,
          client.contactEmail,
          ...(person.extra ?? []),
        ],
      },
    };
  });

  const clientNames = new Set(
    clients.map((client) => client.name.trim().toLowerCase()),
  );
  const saDesk = await loadSaDeskRows(clients);
  for (const director of saDesk.directors) {
    const name = director.fullName.trim();
    if (!name || clientNames.has(name.toLowerCase())) continue;
    const taxpayer = director.taxpayer;
    options.push({
      key: `person:${director.key}`,
      id: director.homeClientId,
      name,
      detail: "Self Assessment",
      search: {
        name,
        dateOfBirth: taxpayer?.dateOfBirth,
        utr: taxpayer?.utr,
        nino: taxpayer?.nino,
        phone: taxpayer?.phone,
        extra: [
          taxpayer?.email,
          taxpayer?.tradingAs,
          ...director.companies.map((company) => company.companyName),
        ],
      },
    });
  }

  return options.sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
}
