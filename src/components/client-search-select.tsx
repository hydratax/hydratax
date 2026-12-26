"use client";

import { useMemo, useState } from "react";
import {
  CLIENT_SEARCH_PLACEHOLDER,
  matchesClientSearch,
  type ClientSearchOption,
} from "@/lib/client-search";

export type { ClientSearchOption };

export function ClientSearchSelect({
  options,
  value,
  onChange,
  emptyLabel = "No client linked",
  placeholder = CLIENT_SEARCH_PLACEHOLDER,
}: {
  options: ClientSearchOption[];
  value: string;
  onChange: (id: string) => void;
  emptyLabel?: string;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.key === value) ?? null;

  const visible = useMemo(
    () =>
      options.filter((option) =>
        matchesClientSearch(query, {
          ...option.search,
          name: option.search.name ?? option.name,
          extra: [...(option.search.extra ?? []), option.detail],
        }),
      ),
    [options, query],
  );

  return (
    <div className="relative">
      <input
        type="search"
        className="input mt-1.5 font-normal"
        placeholder={placeholder}
        autoComplete="off"
        value={open ? query : selected ? selected.name : query}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 150);
        }}
      />
      {open ? (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-white shadow-lg">
          <li>
            <button
              type="button"
              className="block w-full px-3 py-2 text-left text-sm font-normal text-ink-soft hover:bg-sand"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange("");
                setQuery("");
                setOpen(false);
              }}
            >
              {emptyLabel}
            </button>
          </li>
          {visible.length === 0 ? (
            <li className="px-3 py-2 text-sm font-normal text-ink-soft">
              No matching clients.
            </li>
          ) : (
            visible.map((option) => (
              <li key={option.key}>
                <button
                  type="button"
                  className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-sea/5"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(option.key);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  <span className="text-sm font-semibold text-ink">
                    {option.name}
                  </span>
                  {option.detail ? (
                    <span className="text-xs font-normal text-ink-soft">
                      {option.detail}
                    </span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
