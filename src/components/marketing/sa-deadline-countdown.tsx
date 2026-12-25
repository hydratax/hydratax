"use client";

import { useEffect, useState } from "react";

const DEADLINE_MS = Date.parse("2027-01-31T23:59:59Z");

function calcRemaining(now: number) {
  const diff = Math.max(0, DEADLINE_MS - now);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1_000);
  return { days, hours, minutes, seconds, expired: diff === 0 };
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function SaDeadlineCountdown() {
  const [rem, setRem] = useState(() => calcRemaining(Date.now()));

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const id = window.setInterval(() => {
      setRem(calcRemaining(Date.now()));
    }, 1_000);
    return () => window.clearInterval(id);
  }, []);

  if (rem.expired) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
        31 January 2027 deadline passed. File now to minimise HMRC penalties.
      </span>
    );
  }

  const colonStyle = {
    opacity: !mounted || rem.seconds % 2 === 0 ? 1 : 0.15,
    transition: "opacity 180ms ease",
  } as const;

  return (
    <div
      className="inline-flex flex-wrap items-center gap-2 rounded-full border border-sea/25 bg-sea/5 px-3.5 py-1.5 text-xs font-semibold text-sea"
      aria-label={`${rem.days} days and ${rem.hours} hours until the 31 January 2027 Self Assessment deadline`}
    >
      <span className="h-2 w-2 rounded-full bg-sea" aria-hidden />
      <span>
        31 Jan 2027 HMRC deadline:{" "}
        <strong className="font-mono text-ink tabular-nums" suppressHydrationWarning>
          {rem.days}d&nbsp;{pad2(rem.hours)}
          <span style={colonStyle} aria-hidden>
            :
          </span>
          {pad2(rem.minutes)}
          <span style={colonStyle} aria-hidden>
            :
          </span>
          {pad2(rem.seconds)}
        </strong>{" "}
        left
      </span>
    </div>
  );
}
