"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./product-tour.css";
import {
  getTourStepsForPath,
  TOUR_STORAGE_KEY,
} from "@/lib/tour/tourConfig";

function isElementVisible(selector: string): boolean {
  const el = document.querySelector(selector);
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

const NAV_HINT_STORAGE_KEY = "hydratax:nav-hint-seen:v1";

/**
 * Signed-in dashboard & desk onboarding walkthrough (Driver.js).
 * Mounted only inside AppShell; auto-starts once on /dashboard for first-time users.
 */
export function ProductTour() {
  const pathname = usePathname() || "/dashboard";
  const driverRef = useRef<Driver | null>(null);
  const autoStartedRef = useRef(false);
  const [tourSeen, setTourSeen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showFirstTimeHint, setShowFirstTimeHint] = useState(false);
  const [hovered, setHovered] = useState(false);

  const dismissHint = useCallback(() => {
    setShowFirstTimeHint(false);
    try {
      window.localStorage.setItem(NAV_HINT_STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }, []);

  const markSeen = useCallback((status: "completed" | "skipped") => {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, status);
    } catch {
      // ignore storage errors in private browsing
    }
    setTourSeen(true);
  }, []);

  const startTour = useCallback(() => {
    if (driverRef.current) {
      const prev = driverRef.current;
      driverRef.current = null;
      prev.destroy();
    }

    const rawSteps = getTourStepsForPath(pathname);
    const steps: DriveStep[] = rawSteps
      .filter((s) => !s.element || isElementVisible(s.element))
      .map((s) => ({
        element: s.element,
        popover: {
          title: s.title,
          description: s.description,
          side: s.side ?? "bottom",
          align: s.align ?? "center",
        },
      }));

    if (steps.length === 0) return;

    let finishedNaturally = false;

    const instance = driver({
      showProgress: true,
      progressText: "Step {{current}} of {{total}}",
      showButtons: ["next", "previous", "close"],
      nextBtnText: "Next →",
      prevBtnText: "← Back",
      doneBtnText: "Done",
      allowClose: true,
      allowKeyboardControl: true,
      animate: true,
      smoothScroll: true,
      overlayColor: "#042f2e",
      overlayOpacity: 0.62,
      stagePadding: 8,
      stageRadius: 12,
      popoverClass: "hydratax-tour-popover",
      steps,
      onPopoverRender: (popover, { driver: drv }) => {
        const footer = popover.footerButtons;
        if (!footer || footer.querySelector(".hydratax-tour-skip")) return;
        const skipBtn = document.createElement("button");
        skipBtn.type = "button";
        skipBtn.textContent = "Skip";
        skipBtn.className = "hydratax-tour-skip";
        skipBtn.addEventListener("click", () => {
          finishedNaturally = false;
          drv.destroy();
        });
        footer.insertBefore(skipBtn, footer.firstChild);
      },
      onNextClick: (_el, _step, { driver: drv }) => {
        if (drv.isLastStep()) {
          finishedNaturally = true;
          drv.destroy();
        } else {
          drv.moveNext();
        }
      },
      onDestroyed: () => {
        driverRef.current = null;
        markSeen(finishedNaturally ? "completed" : "skipped");
      },
    });

    driverRef.current = instance;
    instance.drive();
  }, [pathname, markSeen]);

  // Read localStorage on mount; auto-start ONLY on /dashboard for first-time signed-in users
  useEffect(() => {
    setMounted(true);
    let existing: string | null = null;
    let hintSeen: string | null = null;
    try {
      existing = window.localStorage.getItem(TOUR_STORAGE_KEY);
      hintSeen = window.localStorage.getItem(NAV_HINT_STORAGE_KEY);
    } catch {
      existing = null;
      hintSeen = null;
    }

    if (!hintSeen) {
      setShowFirstTimeHint(true);
    }

    if (existing) {
      setTourSeen(true);
      return;
    }

    const shouldAutoStart =
      pathname === "/dashboard" ||
      pathname === "/clients" ||
      pathname.startsWith("/clients/");
    if (!shouldAutoStart || autoStartedRef.current) return;
    autoStartedRef.current = true;

    const timer = window.setTimeout(() => {
      startTour();
    }, 800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [pathname, startTour]);

  // Clean up any active tour on unmount
  useEffect(() => {
    return () => {
      if (driverRef.current) {
        const inst = driverRef.current;
        driverRef.current = null;
        inst.destroy();
      }
    };
  }, []);

  if (!mounted) return null;

  const showBubble = showFirstTimeHint || hovered;

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {showBubble ? (
        <div
          role="tooltip"
          style={{
            position: "absolute",
            bottom: "calc(100% + 12px)",
            left: "50%",
            transform: "translateX(-28%)",
            width: "240px",
            zIndex: 70,
          }}
          className="rounded-2xl border-2 border-sea/25 bg-white px-3.5 py-2.5 text-left text-xs leading-relaxed text-ink shadow-[0_18px_40px_-14px_rgba(15,118,110,0.35)]"
        >
          {showFirstTimeHint ? (
            <button
              type="button"
              aria-label="Dismiss navigation tip"
              onClick={dismissHint}
              style={{ position: "absolute", top: "6px", right: "8px" }}
              className="text-sm leading-none text-ink-soft hover:text-ink"
            >
              ×
            </button>
          ) : null}
          <p className="pr-4 font-bold text-sea">Need help navigating?</p>
          <p className="mt-0.5 text-ink-soft">
            Press this button anytime for a guided walkthrough of the website.
          </p>
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              bottom: "-6px",
              left: "28%",
              width: "12px",
              height: "12px",
              transform: "translateX(-50%) rotate(45deg)",
              backgroundColor: "#ffffff",
              borderRight: "2px solid rgba(15, 118, 110, 0.25)",
              borderBottom: "2px solid rgba(15, 118, 110, 0.25)",
            }}
          />
        </div>
      ) : null}

      <button
        type="button"
        data-tour="tour-replay-btn"
        onClick={() => {
          dismissHint();
          startTour();
        }}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-label="Guided website walkthrough"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg transition hover:scale-105 focus:outline-none"
        style={
          tourSeen
            ? {
                backgroundColor: "#0f766e",
                color: "#ffffff",
                boxShadow:
                  "0 0 0 3px rgba(217, 119, 6, 0.35), 0 10px 25px -5px rgba(4, 47, 46, 0.35)",
                border: "2px solid #fcd34d",
              }
            : {
                backgroundColor: "#ffffff",
                color: "#0f766e",
                border: "1px solid #d0d7dd",
              }
        }
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      </button>
    </div>
  );
}
