"use client";

import { useEffect, useState } from "react";

/** Automatically disappears after midnight on 31 January 2027 (UK / UTC). */
export const JAN_2027_PROMO_END_MS = Date.parse("2027-01-31T23:59:59Z");

export function isJan2027PromoActive(now = Date.now()): boolean {
  return now < JAN_2027_PROMO_END_MS;
}

function getTimeLeft(now: number) {
  const diff = JAN_2027_PROMO_END_MS - now;
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1_000);
  return { days, hours, minutes, seconds };
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function NewYearSaBanner() {
  const [timeLeft, setTimeLeft] = useState<ReturnType<typeof getTimeLeft>>(() =>
    getTimeLeft(Date.now()),
  );
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const tick = () => setTimeLeft(getTimeLeft(Date.now()));
    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, []);

  if (!timeLeft) return null;

  const colonStyle = {
    opacity: !mounted || timeLeft.seconds % 2 === 0 ? 0.9 : 0.25,
    transition: "opacity 180ms ease",
    color: "#99f6e4",
  } as const;

  return (
    <div
      data-tour="promo-banner"
      className="relative overflow-hidden text-white"
      style={{
        background:
          "linear-gradient(90deg, #042f2e 0%, #0f766e 50%, #065f46 100%)",
        boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.12)",
      }}
    >
      {/* Soft top glass highlight */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.14) 0%, transparent 100%)",
        }}
        aria-hidden
      />

      <div
        style={{
          padding: "13px 16px",
          columnGap: "18px",
          rowGap: "8px",
          fontSize: "0.875rem",
        }}
        className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-center text-center"
      >
        {/* Crisp 50% OFF badge */}
        <span
          className="inline-flex items-center rounded-full px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider"
          style={{
            background: "linear-gradient(180deg, #ffffff 0%, #e6fffa 100%)",
            color: "#064e3b",
            boxShadow: "0 2px 8px rgba(0,0,0,0.18)",
          }}
        >
          50% OFF · NEW YEAR 2027
        </span>

        {/* Clean promo message */}
        <span className="font-medium text-white/95">
          File your 2025–26 Self Assessment before{" "}
          <strong className="font-bold text-white">31 Jan 2027</strong>
        </span>

        <span className="inline-flex items-center gap-2 font-medium text-white/90">
          <span>Code</span>
          <strong
            className="rounded-md px-2.5 py-0.5 text-xs font-bold tracking-wider"
            style={{
              background: "rgba(255,255,255,0.16)",
              border: "1px solid rgba(255,255,255,0.28)",
              color: "#ffffff",
            }}
          >
            NEWYEAR27
          </strong>
        </span>

        {/* Sleek frosted countdown pill */}
        <span
          className="inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-xs font-semibold"
          style={{
            background: "rgba(4, 47, 46, 0.55)",
            border: "1px solid rgba(153, 246, 228, 0.3)",
            fontFamily: "var(--font-dm-sans), system-ui, sans-serif",
            fontVariantNumeric: "tabular-nums",
            letterSpacing: "0.02em",
            color: "#ffffff",
          }}
          suppressHydrationWarning
        >
          <span
            style={{ backgroundColor: "#5eead4" }}
            className="mr-0.5 h-1.5 w-1.5 rounded-full"
            aria-hidden="true"
          />
          <span>
            {timeLeft.days}
            <span style={{ color: "#99f6e4" }} className="ml-0.5 font-medium">
              d
            </span>
          </span>
          <span style={colonStyle} aria-hidden>
            :
          </span>
          <span>
            {pad2(timeLeft.hours)}
            <span style={{ color: "#99f6e4" }} className="ml-0.5 font-medium">
              h
            </span>
          </span>
          <span style={colonStyle} aria-hidden>
            :
          </span>
          <span>
            {pad2(timeLeft.minutes)}
            <span style={{ color: "#99f6e4" }} className="ml-0.5 font-medium">
              m
            </span>
          </span>
          <span style={colonStyle} aria-hidden>
            :
          </span>
          <span>
            {pad2(timeLeft.seconds)}
            <span style={{ color: "#99f6e4" }} className="ml-0.5 font-medium">
              s
            </span>
          </span>
        </span>
      </div>
    </div>
  );
}
