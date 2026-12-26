/** Logged-in client search: name, date of birth, UTR, NI and phone. */
export const CLIENT_SEARCH_PLACEHOLDER =
  "Search name, date of birth, UTR, NI or phone";

export type ClientSearchFields = {
  name?: string | null;
  dateOfBirth?: string | null;
  dateOfBirths?: Array<string | null | undefined>;
  utr?: string | null;
  utrs?: Array<string | null | undefined>;
  nino?: string | null;
  ninos?: Array<string | null | undefined>;
  phone?: string | null;
  phones?: Array<string | null | undefined>;
  extra?: Array<string | null | undefined>;
};

export type ClientSearchOption = {
  key: string;
  id: string;
  name: string;
  detail?: string | null;
  search: ClientSearchFields;
};

function compact(value: string): string {
  return value.toLowerCase().replace(/[\s\-./]+/g, "");
}

function dobTokens(value: string | null | undefined): string[] {
  const raw = value?.trim();
  if (!raw) return [];
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!iso) return [raw];
  const [, year, month, day] = iso;
  return [
    raw,
    `${day}/${month}/${year}`,
    `${day}-${month}-${year}`,
    `${day}.${month}.${year}`,
    `${day}${month}${year}`,
    `${year}${month}${day}`,
  ];
}

export function clientSearchText(fields: ClientSearchFields): string {
  const raw = clientSearchValues(fields).join(" ").toLowerCase();
  return `${raw} ${compact(raw)}`;
}

export function clientSearchValues(fields: ClientSearchFields): string[] {
  return [
    fields.name,
    fields.utr,
    ...(fields.utrs ?? []),
    fields.nino,
    ...(fields.ninos ?? []),
    fields.phone,
    ...(fields.phones ?? []),
    ...dobTokens(fields.dateOfBirth),
    ...(fields.dateOfBirths ?? []).flatMap((dob) => dobTokens(dob)),
    ...(fields.extra ?? []),
  ].filter((value): value is string => Boolean(value && String(value).trim()));
}

export function matchesClientSearch(
  query: string,
  fields: ClientSearchFields,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = clientSearchValues(fields).join(" ").toLowerCase();
  const qCompact = compact(q);
  return (
    haystack.includes(q) ||
    (qCompact.length > 0 && compact(haystack).includes(qCompact))
  );
}

export function searchFieldsFromClient(client: {
  name?: string | null;
  utr?: string | null;
  nino?: string | null;
  contactPhone?: string | null;
  companyNumber?: string | null;
  vrn?: string | null;
  contactEmail?: string | null;
  deskProfile?: {
    saTaxpayers?: Array<{
      fullName?: string | null;
      dateOfBirth?: string | null;
      utr?: string | null;
      nino?: string | null;
      phone?: string | null;
    }> | null;
  } | null;
}): ClientSearchFields {
  const people = taxpayerSearchFields(client.deskProfile?.saTaxpayers);
  return {
    name: client.name,
    utr: client.utr,
    nino: client.nino,
    phone: client.contactPhone,
    dateOfBirths: people.dateOfBirths,
    utrs: people.utrs,
    ninos: people.ninos,
    phones: people.phones,
    extra: [
      client.companyNumber,
      client.vrn,
      client.contactEmail,
      ...(people.extra ?? []),
    ],
  };
}

export function taxpayerSearchFields(
  taxpayers: Array<{
    fullName?: string | null;
    dateOfBirth?: string | null;
    utr?: string | null;
    nino?: string | null;
    phone?: string | null;
  }> | null | undefined,
): Pick<ClientSearchFields, "dateOfBirths" | "utrs" | "ninos" | "phones" | "extra"> {
  const rows = taxpayers ?? [];
  return {
    dateOfBirths: rows.map((row) => row.dateOfBirth),
    utrs: rows.map((row) => row.utr),
    ninos: rows.map((row) => row.nino),
    phones: rows.map((row) => row.phone),
    extra: rows.map((row) => row.fullName),
  };
}
