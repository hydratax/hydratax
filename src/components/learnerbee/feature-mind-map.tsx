"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  FEATURE_MODULES,
  getTotalFeatureCount,
  searchFeatureMap,
  type FeatureModule,
  type FeatureNode,
} from "@/lib/learnerbee/feature-map";

export function FeatureMindMap() {
  const [query, setQuery] = useState("");
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    FEATURE_MODULES[0]?.id ?? "dashboard",
  );
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(
    FEATURE_MODULES[0]?.features[0]?.id ?? null,
  );

  const totalFeatures = useMemo(() => getTotalFeatureCount(), []);
  const searchHits = useMemo(() => searchFeatureMap(query), [query]);

  const activeModule: FeatureModule = useMemo(
    () =>
      FEATURE_MODULES.find((m) => m.id === selectedModuleId) ??
      FEATURE_MODULES[0],
    [selectedModuleId],
  );

  const activeFeature: FeatureNode | null = useMemo(() => {
    if (!selectedFeatureId) return activeModule.features[0] ?? null;
    for (const mod of FEATURE_MODULES) {
      const found = mod.features.find((f) => f.id === selectedFeatureId);
      if (found) return found;
    }
    return activeModule.features[0] ?? null;
  }, [activeModule, selectedFeatureId]);

  function selectModule(mod: FeatureModule) {
    setSelectedModuleId(mod.id);
    setSelectedFeatureId(mod.features[0]?.id ?? null);
    setQuery("");
  }

  function selectHit(mod: FeatureModule, feature: FeatureNode) {
    setSelectedModuleId(mod.id);
    setSelectedFeatureId(feature.id);
  }

  return (
    <div className="space-y-6">
      {/* Central command header + search */}
      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-sea">
              HydraTax Feature Map
            </p>
            <h1 className="mt-1 text-2xl font-bold text-ink">
              Every module &amp; feature in one place
            </h1>
            <p className="mt-1 text-sm text-ink-soft">
              {FEATURE_MODULES.length} modules · {totalFeatures} features — ask
              a question or click any branch below.
            </p>
          </div>
          <div className="w-full md:w-96">
            <label htmlFor="feature-map-search" className="sr-only">
              Ask about a feature
            </label>
            <input
              id="feature-map-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about any feature (e.g. marginal relief, chat, P60)…"
              className="w-full rounded-xl border border-line bg-sand/30 px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-sea focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Live search results when asking a question */}
        {query.trim() ? (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
              {searchHits.length > 0
                ? `${searchHits.length} matching feature${searchHits.length === 1 ? "" : "s"}`
                : "No exact match — try another keyword or pick a module below"}
            </p>
            {searchHits.length > 0 ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {searchHits.slice(0, 9).map(({ module: mod, feature }) => (
                  <button
                    key={feature.id}
                    type="button"
                    onClick={() => selectHit(mod, feature)}
                    className={`rounded-xl border p-3 text-left transition ${
                      activeFeature?.id === feature.id
                        ? "border-sea bg-sea/5"
                        : "border-line bg-sand/20 hover:border-sea/40 hover:bg-white"
                    }`}
                  >
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${mod.accent}`}
                    >
                      {mod.shortName}
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-ink">
                      {feature.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-ink-soft">
                      {feature.summary}
                    </p>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Visual Mind Map: Central hub -> Module branches */}
      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="flex flex-col items-center">
          <div className="rounded-full bg-sea px-5 py-2 text-sm font-bold text-white shadow-sm">
            HydraTax Platform
          </div>
          <div className="h-5 w-px bg-line" aria-hidden />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {FEATURE_MODULES.map((mod) => {
            const isSelected = mod.id === activeModule.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => selectModule(mod)}
                className={`flex flex-col rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? "border-sea bg-sea/5 ring-2 ring-sea/20"
                    : "border-line bg-sand/20 hover:border-sea/40 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${mod.accent}`}
                  >
                    {mod.shortName}
                  </span>
                  <span className="text-xs font-semibold text-ink-soft">
                    {mod.features.length}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-ink">
                  {mod.name}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-ink-soft">
                  {mod.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected module branch + feature detail panel */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-line bg-white p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-sea">
                Module branch
              </p>
              <h2 className="text-lg font-bold text-ink">
                {activeModule.name}
              </h2>
            </div>
            <Link
              href={activeModule.href}
              className="btn btn-secondary text-xs"
            >
              Open module
            </Link>
          </div>
          <p className="mt-1 text-xs text-ink-soft">{activeModule.tagline}</p>

          <ul className="mt-4 space-y-2">
            {activeModule.features.map((feature) => {
              const isSelected = activeFeature?.id === feature.id;
              return (
                <li key={feature.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedFeatureId(feature.id)}
                    className={`w-full rounded-xl border px-3.5 py-3 text-left transition ${
                      isSelected
                        ? "border-sea bg-sea/5"
                        : "border-line bg-sand/20 hover:border-sea/40 hover:bg-white"
                    }`}
                  >
                    <p className="text-sm font-semibold text-ink">
                      {feature.title}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      {feature.summary}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-2xl border border-line bg-white p-6 shadow-sm lg:col-span-7">
          {activeFeature ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${activeModule.accent}`}
                  >
                    {activeModule.name}
                  </span>
                  <h3 className="mt-2 text-xl font-bold text-ink">
                    {activeFeature.title}
                  </h3>
                </div>
                {activeFeature.href ? (
                  <Link
                    href={activeFeature.href}
                    className="btn btn-primary text-sm"
                  >
                    {activeFeature.ctaLabel ?? "Open feature"}
                  </Link>
                ) : null}
              </div>

              <p className="text-sm leading-relaxed text-ink">
                {activeFeature.details}
              </p>

              <div className="rounded-xl border border-line bg-sand/30 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">
                  How to use
                </p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink">
                  {activeFeature.howToUse.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
