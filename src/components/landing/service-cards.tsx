"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const SERVICES = [
  {
    id: "sa",
    badge: "Self Assessment",
    title: "Self Assessment (SA100)",
    tagline: "Personal tax returns in minutes",
    summary:
      "Upload bank statements or scan a P60 or P45, review your live SA302 calculation, and file directly with HMRC.",
    points: [
      "SA100, SA102, SA103 & SA105 included",
      "Automatic P60 & P45 PDF scanner",
      "Live SA302 tax & payments on account",
    ],
    metricLabel: "2025–26 filing",
    metricValue: "Direct HMRC submit",
  },
  {
    id: "ct600",
    badge: "Corporation Tax",
    title: "Corporation Tax (CT600)",
    tagline: "Year-end accounts & CT600 together",
    summary:
      "Prepare FRS 105 micro-entity accounts, calculate 19% / 25% marginal relief automatically, and file from one desk.",
    points: [
      "Automatic HMRC small & marginal relief",
      "Balanced FRS 105 P&L and balance sheet",
      "HMRC CT600 & Companies House iXBRL",
    ],
    metricLabel: "Accounts standard",
    metricValue: "FRS 105 & 102 1A",
  },
  {
    id: "vat",
    badge: "MTD VAT",
    title: "Making Tax Digital VAT",
    tagline: "Books to nine VAT boxes, cleanly",
    summary:
      "Pull figures straight from reconciled bank books, review all nine VAT boxes, and submit quarterly returns to HMRC.",
    points: [
      "Auto-maps income & expenses to VAT boxes",
      "Clear obligation & deadline tracking",
      "Timestamped HMRC submission receipts",
    ],
    metricLabel: "Quarterly returns",
    metricValue: "HMRC MTD ready",
  },
  {
    id: "paye",
    badge: "PAYE / RTI",
    title: "PAYE Payroll & RTI",
    tagline: "Payroll that files on payday",
    summary:
      "Run monthly or weekly payroll, generate payslips and P32 summaries, and submit FPS and EPS directly to HMRC.",
    points: [
      "Payslips, P60, P45 & BACS files",
      "Workplace pension & auto-enrolment",
      "FPS on payday plus EPS when nil",
    ],
    metricLabel: "Employer filings",
    metricValue: "FPS & EPS direct",
  },
] as const;

export function ServiceCards() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [maxShift, setMaxShift] = useState(0);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const updateMode = () => setIsDesktop(mq.matches);
    updateMode();
    mq.addEventListener("change", updateMode);
    return () => mq.removeEventListener("change", updateMode);
  }, []);

  useEffect(() => {
    if (!isDesktop) return;

    function measure() {
      const track = trackRef.current;
      const vp = viewportRef.current;
      if (!track || !vp) return;
      setMaxShift(Math.max(0, track.scrollWidth - vp.clientWidth));
    }

    function onScroll() {
      const section = sectionRef.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const scrollable = section.offsetHeight - window.innerHeight;
      if (scrollable <= 0) {
        setProgress(0);
        return;
      }
      const raw = -rect.top / scrollable;
      setProgress(Math.max(0, Math.min(1, raw)));
    }

    measure();
    onScroll();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onScroll);
    };
  }, [isDesktop]);

  const activeIndex = Math.min(
    SERVICES.length - 1,
    Math.round(progress * (SERVICES.length - 1)),
  );

  function jumpToCard(idx: number) {
    const section = sectionRef.current;
    if (!section || !isDesktop) return;
    const scrollable = section.offsetHeight - window.innerHeight;
    const targetTop =
      section.offsetTop + (idx / (SERVICES.length - 1)) * scrollable;
    window.scrollTo({ top: targetTop, behavior: "smooth" });
  }

  return (
    <section
      ref={sectionRef}
      id="services"
      data-tour="services-section"
      style={{
        backgroundColor: "#ffffff",
        ...(isDesktop ? { height: "215vh" } : {}),
      }}
      className="relative"
    >
      <div
        style={
          isDesktop
            ? { position: "sticky", top: "4.5rem" }
            : undefined
        }
        className="mx-auto max-w-6xl px-4 py-14 md:px-6 lg:py-16"
      >
        {/* Sticky header row */}
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
              Filing services
            </p>
            <h2 className="display mt-2 text-3xl text-ink md:text-5xl">
              Four filings. One practice desk.
            </h2>
            <p className="mt-2.5 text-sm text-ink-soft md:text-base">
              Scroll to glide through every UK HMRC filing built into HydraTax.
            </p>
          </div>

          {/* Interactive jump pills + scroll progress */}
          <div className="flex flex-col items-start gap-2.5 lg:items-end">
            <div className="flex flex-wrap gap-1.5">
              {SERVICES.map((s, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => jumpToCard(idx)}
                    style={
                      isActive
                        ? { backgroundColor: "#0f766e", color: "#ffffff" }
                        : { backgroundColor: "#ffffff", color: "#475569" }
                    }
                    className="rounded-full border border-line px-3.5 py-1 text-xs font-semibold shadow-sm transition"
                  >
                    {s.badge}
                  </button>
                );
              })}
            </div>
            {isDesktop ? (
              <div
                style={{ backgroundColor: "#dbe7e5", width: "220px" }}
                className="h-1.5 overflow-hidden rounded-full"
              >
                <div
                  style={{
                    width: `${Math.max(12, progress * 100)}%`,
                    backgroundColor: "#0f766e",
                  }}
                  className="h-full rounded-full transition-[width] duration-75"
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* Horizontal scroll-linked glossy track (no horizontal scrollbar) */}
        <div
          ref={viewportRef}
          style={{
            overflowX: isDesktop ? "hidden" : "auto",
            overflowY: "visible",
            scrollbarWidth: "none",
          }}
          className="mt-9 pb-2"
        >
          <div
            ref={trackRef}
            style={
              isDesktop
                ? {
                    transform: `translate3d(-${progress * maxShift}px, 0, 0)`,
                    willChange: "transform",
                  }
                : undefined
            }
            className="flex gap-5"
          >
            {SERVICES.map((service, idx) => {
              const isActive = idx === activeIndex;
              return (
                <article
                  key={service.id}
                  style={{
                    minWidth: isDesktop ? "420px" : "min(300px, 84vw)",
                    maxWidth: isDesktop ? "420px" : "86vw",
                    backgroundColor: "#ffffff",
                  }}
                  className={`gloss-card relative flex flex-col justify-between overflow-hidden rounded-3xl border p-6 transition duration-300 ${
                    isActive
                      ? "border-sea/60 shadow-[0_24px_60px_-24px_rgba(15,118,110,0.38)] ring-1 ring-sea/30"
                      : "border-line shadow-[0_14px_34px_-24px_rgba(15,23,42,0.22)]"
                  }`}
                >
                  <div className="gloss-shine" aria-hidden />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-sea/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-sea">
                        0{idx + 1} · {service.badge}
                      </span>
                      <span className="text-xs font-semibold text-ink-soft">
                        {service.metricValue}
                      </span>
                    </div>

                    <h3 className="display mt-4 text-2xl text-ink">
                      {service.title}
                    </h3>
                    <p className="mt-1 text-sm font-semibold text-sea">
                      {service.tagline}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                      {service.summary}
                    </p>

                    <ul className="mt-5 space-y-2 border-t border-line/80 pt-4 text-xs text-ink">
                      {service.points.map((point) => (
                        <li key={point} className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-800">
                            ✓
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-line/80 pt-4">
                    <span className="text-[11px] font-medium text-ink-soft">
                      {service.metricLabel}
                    </span>
                    <Link
                      href="/pricing"
                      className="text-xs font-bold text-sea hover:underline"
                    >
                      See pricing →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
