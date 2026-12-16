"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { updateClient } from "@/server/actions/clients";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { AddressFields } from "@/components/forms/address-fields";
import { AbbrInfo } from "@/components/desk/abbr-info";
import { addressPartsDisplay } from "@/lib/address-parts";

function Row({
  label,
  value,
  figures = false,
}: {
  label: ReactNode;
  value?: string | null;
  figures?: boolean;
}) {
  const empty = !value?.trim();
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-ink-soft">{label}</dt>
      <dd
        className={`text-right font-medium ${
          empty ? "text-ink-soft" : "text-ink"
        } ${figures ? "figures" : ""}`}
      >
        {empty ? "—" : value}
      </dd>
    </div>
  );
}

export type Sa800PartnershipClient = {
  id: string;
  name: string;
  utr: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
};

export function Sa800PartnershipProfile({
  client,
}: {
  client: Sa800PartnershipClient;
}) {
  const router = useRouter();
  const incomplete = !client.utr?.trim();
  const [editing, setEditing] = useState(incomplete);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <div id="sa800-partnership-details" className="panel scroll-mt-24 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="display text-2xl">Partnership details</h2>
            <p className="mt-0.5 text-sm text-ink-soft">{client.name}</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary text-sm"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
        </div>
        <dl className="mt-4 grid gap-x-8 divide-y divide-line text-sm sm:grid-cols-2 sm:divide-y-0">
          <div className="divide-y divide-line sm:pr-4">
            <Row label="Partnership name" value={client.name} />
            <Row
              label={
                <span className="inline-flex items-center gap-1">
                  Partnership UTR
                  <AbbrInfo code="UTR" />
                </span>
              }
              value={client.utr}
              figures
            />
            <Row label="Phone" value={client.contactPhone} figures />
          </div>
          <div className="divide-y divide-line sm:border-l sm:border-line sm:pl-4">
            <Row label="Email" value={client.contactEmail} />
            <Row
              label="Address"
              value={addressPartsDisplay(client.address)}
            />
          </div>
        </dl>
      </div>
    );
  }

  return (
    <form
      id="sa800-partnership-details"
      className="panel scroll-mt-24 space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          try {
            await updateClient({
              clientId: client.id,
              name: String(fd.get("name") || client.name),
              type: "partnership",
              utr: String(fd.get("utr") || "") || undefined,
              address: String(fd.get("address") || "") || undefined,
              contactEmail: String(fd.get("contactEmail") || "") || undefined,
              contactPhone: String(fd.get("contactPhone") || "") || undefined,
            });
            setEditing(false);
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save");
          }
        });
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="display text-2xl">Partnership details</h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            Used on the SA800 stationery and partner statements
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary text-sm"
          onClick={() => setEditing(false)}
        >
          Cancel
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 sm:col-span-2">
          <span className="label">Partnership name</span>
          <input
            name="name"
            className="input"
            required
            defaultValue={client.name}
          />
        </label>
        <label className="block space-y-1">
          <span className="label inline-flex items-center gap-1">
            Partnership UTR
            <AbbrInfo code="UTR" />
          </span>
          <input
            name="utr"
            className="input figures"
            defaultValue={client.utr ?? ""}
          />
        </label>
        <label className="block space-y-1">
          <span className="label">Phone</span>
          <input
            name="contactPhone"
            className="input figures"
            defaultValue={client.contactPhone ?? ""}
          />
        </label>
        <label className="block space-y-1 sm:col-span-2">
          <span className="label">Email</span>
          <input
            name="contactEmail"
            type="email"
            className="input"
            defaultValue={client.contactEmail ?? ""}
          />
        </label>
        <div className="sm:col-span-2">
          <AddressFields defaultValue={client.address ?? ""} />
        </div>
      </div>
      <FormErrorBanner error={error} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save details"}
      </button>
    </form>
  );
}
