"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function DynamicHero() {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const maxDragRef = useRef(0);
  const [dragX, setDragX] = useState(0);
  const [unlocked, setUnlocked] = useState(false);

  const THUMB = 48;
  const PAD = 6;

  function goCreateAccount() {
    if (unlocked) return;
    setUnlocked(true);
    router.push("/create-account");
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (unlocked) return;
    const track = trackRef.current;
    if (!track) return;
    draggingRef.current = true;
    startXRef.current = e.clientX - dragX;
    maxDragRef.current = Math.max(0, track.clientWidth - THUMB - PAD * 2);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current || unlocked) return;
    const next = Math.max(
      0,
      Math.min(maxDragRef.current, e.clientX - startXRef.current),
    );
    setDragX(next);
    if (maxDragRef.current > 0 && next >= maxDragRef.current * 0.78) {
      draggingRef.current = false;
      setDragX(maxDragRef.current);
      goCreateAccount();
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    // Tap / short click also opens create-account smoothly
    if (dragX < 8) {
      const max = trackRef.current
        ? Math.max(0, trackRef.current.clientWidth - THUMB - PAD * 2)
        : 200;
      setDragX(max);
      window.setTimeout(goCreateAccount, 220);
    } else {
      setDragX(0);
    }
  }

  const ratio =
    maxDragRef.current > 0 ? Math.min(1, dragX / maxDragRef.current) : 0;

  return (
    <section
      style={{ backgroundColor: "#ffffff" }}
      className="relative overflow-x-clip"
    >
      {/* Glossy pearlescent light sheen + ultra-subtle grid on pure white */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "radial-gradient(65% 50% at 50% -5%, rgba(15, 118, 110, 0.09) 0%, rgba(255, 255, 255, 0) 70%), radial-gradient(40% 35% at 85% 20%, rgba(14, 165, 233, 0.06) 0%, transparent 70%), linear-gradient(to right, rgba(15, 23, 42, 0.028) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 23, 42, 0.028) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 100% 100%, 56px 56px, 56px 56px",
          maskImage:
            "radial-gradient(ellipse 80% 70% at 50% 35%, #000 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 70% at 50% 35%, #000 35%, transparent 100%)",
          pointerEvents: "none",
        }}
      />

      <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-4 py-16 text-center sm:px-6 md:py-24">
        <p
          style={{
            color: "#0f766e",
            letterSpacing: "0.14em",
            background: "linear-gradient(180deg, #ffffff 0%, #f1f7f6 100%)",
            border: "1px solid rgba(15, 118, 110, 0.2)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.95), 0 6px 18px -10px rgba(15,118,110,0.3)",
          }}
          className="rounded-full px-4 py-1.5 text-[11px] font-bold uppercase sm:text-xs"
        >
          HydraTax · UK Tax &amp; Accounting Software
        </p>

        <h1
          style={{
            fontSize: "clamp(2.35rem, 6vw, 4.5rem)",
            lineHeight: 1.06,
            letterSpacing: "-0.03em",
          }}
          className="display mt-5 font-semibold text-ink"
        >
          <span className="block">Built by UK accountants.</span>
          <span style={{ color: "#0f766e" }} className="block">
            Easier tax for everyone.
          </span>
        </h1>

        <p className="mt-6 max-w-xl text-sm leading-relaxed text-ink-soft sm:text-base md:text-lg">
          We live the desk, so we built a calmer way to file VAT, Corporation
          Tax, PAYE and Self Assessment in one place, without the tangle.
        </p>

        {/* Single sleek swipeable (and clickable) CTA */}
        <div className="mt-10 flex w-full justify-center">
          <div
            ref={trackRef}
            role="button"
            tabIndex={0}
            data-tour="hero-cta"
            aria-label="Slide or click to start for free"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                goCreateAccount();
              }
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            style={{
              position: "relative",
              width: "min(320px, 100%)",
              height: "62px",
              padding: `${PAD}px`,
              borderRadius: "9999px",
              background:
                "linear-gradient(180deg, #ffffff 0%, #f1f7f6 55%, #e6f2f0 100%)",
              border: "1.5px solid rgba(15, 118, 110, 0.28)",
              boxShadow:
                "inset 0 2px 3px rgba(255, 255, 255, 0.98), inset 0 -2px 4px rgba(15, 118, 110, 0.08), 0 18px 40px -14px rgba(15, 118, 110, 0.3)",
              userSelect: "none",
              touchAction: "pan-y",
              cursor: "pointer",
            }}
            className="flex items-center overflow-hidden"
          >
            {/* Specular top glass highlight */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                top: "2px",
                left: "16px",
                right: "16px",
                height: "44%",
                borderRadius: "9999px",
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0) 100%)",
                pointerEvents: "none",
              }}
            />

            {/* Glossy theme-colour wave sweeping left -> right to invite swiping */}
            {!unlocked ? (
              <div
                aria-hidden="true"
                className="hydra-swipe-wave-bar"
                style={{
                  position: "absolute",
                  top: "-20%",
                  bottom: "-20%",
                  left: 0,
                  width: "46%",
                  background:
                    "linear-gradient(90deg, rgba(15, 118, 110, 0) 0%, rgba(15, 118, 110, 0.22) 28%, rgba(20, 184, 166, 0.34) 50%, rgba(255, 255, 255, 0.65) 62%, rgba(15, 118, 110, 0.16) 78%, rgba(15, 118, 110, 0) 100%)",
                  pointerEvents: "none",
                  zIndex: 1,
                }}
              />
            ) : null}

            {/* Soft emerald glass trail behind thumb */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: `${PAD}px`,
                width: `${THUMB + dragX}px`,
                borderRadius: "9999px",
                background:
                  "linear-gradient(90deg, rgba(15, 118, 110, 0.22) 0%, rgba(20, 184, 166, 0.14) 100%)",
                transition: draggingRef.current ? "none" : "width 240ms ease",
                pointerEvents: "none",
              }}
            />

            {/* Glossy emerald circular thumb */}
            <div
              style={{
                position: "relative",
                zIndex: 2,
                width: `${THUMB}px`,
                height: `${THUMB}px`,
                borderRadius: "9999px",
                background:
                  "linear-gradient(180deg, #16a394 0%, #0f766e 55%, #0b5d56 100%)",
                color: "#ffffff",
                transform: `translateX(${dragX}px)`,
                transition: draggingRef.current
                  ? "none"
                  : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
                boxShadow:
                  "inset 0 1.5px 2px rgba(255, 255, 255, 0.55), 0 8px 18px -6px rgba(15, 118, 110, 0.65)",
              }}
              className="flex shrink-0 items-center justify-center"
            >
              {unlocked ? (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="hydra-thumb-nudge-icon"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="13 6 19 12 13 18" />
                </svg>
              )}
            </div>

            {/* Centered crisp ink label */}
            <span
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                paddingLeft: `${THUMB + 10}px`,
                paddingRight: "20px",
                textAlign: "center",
                color: "#0f172a",
                opacity: Math.max(0.15, 1 - ratio * 1.15),
                fontSize: "0.92rem",
                fontWeight: 700,
                letterSpacing: "0.01em",
                pointerEvents: "none",
                zIndex: 2,
              }}
            >
              {unlocked ? "Opening workspace…" : "Slide to start for free"}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
