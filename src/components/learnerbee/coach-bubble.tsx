"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ProductTour } from "@/components/tour/product-tour";
import { highlightWhatsNext } from "@/lib/tour/whats-next";
import {
  COACH_HOME_ACTIONS,
  COACH_HOME_PROMPT,
  getPlaybook,
  type Playbook,
} from "@/lib/learnerbee/playbooks";
import {
  FEATURE_MODULES,
  getTotalFeatureCount,
  searchFeatureMap,
  type FeatureModule,
  type FeatureNode,
} from "@/lib/learnerbee/feature-map";

type View =
  | { mode: "home" }
  | { mode: "modules" }
  | { mode: "module"; mod: FeatureModule }
  | { mode: "feature"; mod: FeatureModule; feature: FeatureNode }
  | { mode: "playbook"; playbook: Playbook; stepIndex: number };

/**
 * learnerbee — floating help desk & feature explorer.
 * Powered by the HydraTax Feature Memory Map + curated step-by-step playbooks.
 */
export function LearnerbeeCoachBubble() {
  const pathname = usePathname();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ mode: "home" });
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  const totalFeatures = useMemo(() => getTotalFeatureCount(), []);
  const searchHits = useMemo(() => searchFeatureMap(query), [query]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function goHome() {
    setQuery("");
    setView({ mode: "home" });
  }

  function startPlaybook(id: string) {
    const playbook = getPlaybook(id);
    if (!playbook) return;
    setQuery("");
    setView({ mode: "playbook", playbook, stepIndex: 0 });
  }

  function openFeature(mod: FeatureModule, feature: FeatureNode) {
    setQuery("");
    setView({ mode: "feature", mod, feature });
  }

  const step =
    view.mode === "playbook" ? view.playbook.steps[view.stepIndex] : null;
  const atEnd =
    view.mode === "playbook" &&
    view.stepIndex >= view.playbook.steps.length - 1;
  const stepNumber = view.mode === "playbook" ? view.stepIndex + 1 : 0;
  const stepTotal = view.mode === "playbook" ? view.playbook.steps.length : 0;

  const headerTitle =
    view.mode === "home"
      ? "HydraTax Help Desk"
      : view.mode === "modules"
        ? "All Modules & Features"
        : view.mode === "module"
          ? view.mod.name
          : view.mode === "feature"
            ? view.feature.title
            : view.playbook.title;

  return (
    <div className="pointer-events-none fixed bottom-5 left-4 z-[60] flex flex-col items-start gap-3 sm:bottom-6 sm:left-6">
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="HydraTax help"
          className="pointer-events-auto flex w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-[0_18px_50px_-24px_rgba(15,23,42,0.45)]"
        >
          <header className="flex items-center justify-between gap-2 border-b border-line bg-sea px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/80">
                Help &amp; Feature Map
              </p>
              <p className="truncate text-sm font-semibold">{headerTitle}</p>
            </div>
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-lg leading-none text-white/90 transition hover:bg-white/15"
              aria-label="Close help"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>

          {/* Ask about any feature */}
          <div className="border-b border-line bg-sand/20 px-3 py-2.5">
            <label htmlFor={`${panelId}-ask`} className="sr-only">
              Ask about a feature
            </label>
            <input
              id={`${panelId}-ask`}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about any feature (e.g. VAT, P60, chat)…"
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-soft focus:border-sea focus:outline-none"
            />
          </div>

          <div className="max-h-[min(28rem,65vh)] space-y-3 overflow-y-auto px-4 py-4">
            {query.trim() ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  {searchHits.length > 0
                    ? `${searchHits.length} matching feature${searchHits.length === 1 ? "" : "s"}`
                    : "No matching feature found"}
                </p>
                {searchHits.length > 0 ? (
                  <ul className="space-y-2">
                    {searchHits.slice(0, 8).map(({ module: mod, feature }) => (
                      <li key={feature.id}>
                        <button
                          type="button"
                          onClick={() => openFeature(mod, feature)}
                          className="w-full rounded-xl border border-line bg-sand/30 px-3 py-2.5 text-left transition hover:border-sea/40 hover:bg-sea/5"
                        >
                          <span className="text-[11px] font-bold uppercase tracking-wide text-sea">
                            {mod.shortName}
                          </span>
                          <p className="text-sm font-semibold text-ink">
                            {feature.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-ink-soft">
                            {feature.summary}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setView({ mode: "modules" });
                    }}
                    className="btn btn-secondary w-full text-xs"
                  >
                    Browse all {FEATURE_MODULES.length} modules
                  </button>
                )}
              </div>
            ) : view.mode === "home" ? (
              <>
                <p className="text-sm font-medium text-ink">
                  {COACH_HOME_PROMPT}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setTimeout(() => highlightWhatsNext(pathname || "/"), 80);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-3 text-left transition hover:bg-amber-100/80"
                >
                  <div>
                    <p className="text-sm font-bold text-amber-950">
                      What&apos;s next?
                    </p>
                    <p className="text-xs text-amber-900/80">
                      Highlight the next step to take on this screen
                    </p>
                  </div>
                  <span className="text-sm font-bold text-amber-900" aria-hidden>
                    →
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setView({ mode: "modules" })}
                  className="flex w-full items-center justify-between rounded-xl border border-sea/30 bg-sea/5 px-3.5 py-3 text-left transition hover:bg-sea/10"
                >
                  <div>
                    <p className="text-sm font-bold text-sea">
                      Explore all features by module
                    </p>
                    <p className="text-xs text-ink-soft">
                      {FEATURE_MODULES.length} modules · {totalFeatures} features
                    </p>
                  </div>
                  <span className="text-sm font-bold text-sea" aria-hidden>
                    →
                  </span>
                </button>

                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">
                    Quick walkthroughs
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {COACH_HOME_ACTIONS.map((action) => (
                      <li key={action.label}>
                        {action.kind === "playbook" ? (
                          <button
                            type="button"
                            className="w-full rounded-xl border border-line bg-sand/40 px-3 py-2 text-left text-sm font-semibold text-ink transition hover:border-sea/40 hover:bg-sea/5"
                            onClick={() => startPlaybook(action.id)}
                          >
                            {action.label}
                          </button>
                        ) : (
                          <Link
                            href={action.href}
                            className="block w-full rounded-xl border border-line bg-sand/40 px-3 py-2 text-left text-sm font-semibold text-ink transition hover:border-sea/40 hover:bg-sea/5"
                            onClick={() => setOpen(false)}
                          >
                            {action.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : view.mode === "modules" ? (
              <ul className="space-y-2">
                {FEATURE_MODULES.map((mod) => (
                  <li key={mod.id}>
                    <button
                      type="button"
                      onClick={() => setView({ mode: "module", mod })}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-sand/30 px-3 py-2.5 text-left transition hover:border-sea/40 hover:bg-sea/5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {mod.name}
                        </p>
                        <p className="truncate text-xs text-ink-soft">
                          {mod.tagline}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-ink-soft">
                        {mod.features.length}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : view.mode === "module" ? (
              <div className="space-y-2">
                <p className="text-xs text-ink-soft">{view.mod.tagline}</p>
                <ul className="space-y-2">
                  {view.mod.features.map((feature) => (
                    <li key={feature.id}>
                      <button
                        type="button"
                        onClick={() => openFeature(view.mod, feature)}
                        className="w-full rounded-xl border border-line bg-sand/30 px-3 py-2.5 text-left transition hover:border-sea/40 hover:bg-sea/5"
                      >
                        <p className="text-sm font-semibold text-ink">
                          {feature.title}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {feature.summary}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : view.mode === "feature" ? (
              <div className="space-y-3">
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${view.mod.accent}`}
                >
                  {view.mod.name}
                </span>
                <p className="text-sm leading-relaxed text-ink">
                  {view.feature.details}
                </p>
                <div className="rounded-xl border border-line bg-sand/30 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">
                    How to use
                  </p>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-ink">
                    {view.feature.howToUse.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
                {view.feature.href ? (
                  <Link
                    href={view.feature.href}
                    className="btn btn-primary inline-flex w-full justify-center text-sm"
                    onClick={() => setOpen(false)}
                  >
                    {view.feature.ctaLabel ?? "Open feature"}
                  </Link>
                ) : null}
              </div>
            ) : step ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">
                  Step {stepNumber} of {stepTotal}
                </p>
                <p className="text-base font-semibold text-ink">{step.title}</p>
                <p className="text-sm leading-relaxed text-ink-soft">
                  {step.body}
                </p>
                {step.href ? (
                  <Link
                    href={step.href}
                    className="btn btn-primary inline-flex w-full justify-center text-sm"
                  >
                    {step.ctaLabel ?? "Open this page"}
                  </Link>
                ) : null}
                {atEnd ? (
                  <p className="rounded-xl bg-sea/5 px-3 py-2 text-sm font-semibold text-ink">
                    You’re at the last step — finish on the desk, or start
                    another guide.
                  </p>
                ) : null}
              </>
            ) : null}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sand/30 px-3 py-2.5">
            {view.mode === "playbook" ? (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    disabled={view.stepIndex === 0}
                    onClick={() =>
                      setView({
                        ...view,
                        stepIndex: Math.max(0, view.stepIndex - 1),
                      })
                    }
                  >
                    Back
                  </button>
                  {!atEnd ? (
                    <button
                      type="button"
                      className="btn btn-primary text-xs"
                      onClick={() =>
                        setView({
                          ...view,
                          stepIndex: Math.min(
                            view.playbook.steps.length - 1,
                            view.stepIndex + 1,
                          ),
                        })
                      }
                    >
                      Next
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary text-xs"
                      onClick={goHome}
                    >
                      More help
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="text-xs font-semibold text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                  onClick={goHome}
                >
                  Start over
                </button>
              </>
            ) : view.mode === "feature" ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() => setView({ mode: "module", mod: view.mod })}
                >
                  ← {view.mod.shortName}
                </button>
              </>
            ) : view.mode === "module" ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() => setView({ mode: "modules" })}
                >
                  ← All modules
                </button>
              </>
            ) : view.mode === "modules" ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={goHome}
                >
                  ← Home
                </button>
              </>
            ) : (
              <>
                <p className="px-1 text-xs text-ink-soft">
                  Ask or browse by module.
                </p>
              </>
            )}
          </footer>
        </div>
      ) : null}

      <div className="pointer-events-auto flex items-center gap-2.5">
        <button
          type="button"
          data-tour="help-bubble-btn"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-sea px-4 text-sm font-bold text-white shadow-[0_12px_28px_-12px_rgba(15,118,110,0.85)] transition hover:bg-sea-deep"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => {
            setOpen((v) => !v);
            if (!open) {
              setQuery("");
              setView({ mode: "home" });
            }
          }}
        >
          <span
            className="flex size-6 items-center justify-center rounded-full bg-white/15 text-xs"
            aria-hidden
          >
            ?
          </span>
          {open ? "Close" : "Help"}
        </button>
        <ProductTour />
      </div>
    </div>
  );
}
