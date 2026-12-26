"use client";

import { useEffect, useState } from "react";

const DIFFERENTIATORS = [
  {
    title: "Practice-first, not single-company",
    body: "Multi-client desk, deadlines, and staff roles, built for firms juggling dozens of entities rather than a solo micro-company wizard.",
  },
  {
    title: "Four filings, one ledger",
    body: "VAT, Self Assessment, CT600 and PAYE share integer-pence books. Enter once; file everywhere without retyping.",
  },
  {
    title: "Compliance engineered in",
    body: "OAuth token encryption, fraud-prevention headers blocked if incomplete, environment isolation, immutable audit hash chain.",
  },
  {
    title: "Guided filing UX",
    body: "Hydra’s prepare → review → submit rhythm keeps juniors safe, while partners jump between clients without losing the thread.",
  },
] as const;

const FEATURES = [
  {
    badge: "Internal messaging",
    title: "Company & Team Chat",
    body: "Keep every filing conversation inside the practice — 1-to-1 DMs, a team-wide channel, file attachments, and instant links to client records.",
    highlights: [
      "Direct messages & practice-wide team channel",
      "Share PDFs, spreadsheets, and screenshots in-thread",
      "Unread badges so urgent questions never get missed",
    ],
  },
  {
    badge: "Client outreach",
    title: "Bulk Client Emails",
    body: "Send Self Assessment reminders, VAT quarter chases, and seasonal updates to selected clients in one click — using your practice branding.",
    highlights: [
      "Filter by service or select specific clients",
      "Reusable templates for deadlines & document requests",
      "Sent history logged cleanly against each client",
    ],
  },
  {
    badge: "Onboarding & AML",
    title: "Tracked Engagement & Onboarding",
    body: "Send digital engagement letters, collect client details and ID documents, and see exactly who has signed and who still needs a nudge.",
    highlights: [
      "Live status: Draft, Sent, Viewed, and Signed",
      "Built-in AML & KYC identity checklist",
      "Automatic PDF copy saved to the client profile",
    ],
  },
  {
    badge: "Practice workflow",
    title: "Task Management",
    body: "Create and assign filing tasks to one or more team members with deadlines, urgency tags, linked client profiles, and file attachments.",
    highlights: [
      "Multi-assignee tasks with unread notifications",
      "Attach working papers & link directly to a client",
      "Progress comments and one-click completion",
    ],
  },
  {
    badge: "New business",
    title: "Enquiry Management",
    body: "Capture incoming prospect enquiries in one place, track follow-ups, and convert won leads straight into active client records without retyping.",
    highlights: [
      "Centralised log of every incoming client enquiry",
      "Assign owners and track quote-to-client progress",
      "Convert approved enquiries directly into clients",
    ],
  },
  {
    badge: "Document collection",
    title: "Client Portal & Requests",
    body: "Give clients a simple, secure link to upload bank statements, P60s, and receipts — landing straight inside their filing workspace.",
    highlights: [
      "No client password headaches for quick uploads",
      "Documents route straight to the right client desk",
      "Clear audit trail of every file received",
    ],
  },
] as const;

export function FeaturesAndDifference() {
  const [featureIndex, setFeatureIndex] = useState(0);
  const [whyIndex, setWhyIndex] = useState(0);
  const [pausedFeatures, setPausedFeatures] = useState(false);
  const [pausedWhy, setPausedWhy] = useState(false);

  useEffect(() => {
    if (pausedFeatures) return;
    const id = window.setInterval(
      () => setFeatureIndex((i) => (i + 1) % FEATURES.length),
      3800,
    );
    return () => window.clearInterval(id);
  }, [pausedFeatures]);

  useEffect(() => {
    if (pausedWhy) return;
    const id = window.setInterval(
      () => setWhyIndex((i) => (i + 1) % DIFFERENTIATORS.length),
      4200,
    );
    return () => window.clearInterval(id);
  }, [pausedWhy]);

  const feature = FEATURES[featureIndex];
  const why = DIFFERENTIATORS[whyIndex];

  return (
    <>
      <section
        id="features"
        className="relative overflow-hidden py-16 md:py-24"
        style={{
          background:
            "radial-gradient(60% 55% at 50% 0%, rgba(15, 118, 110, 0.08) 0%, rgba(255, 255, 255, 0) 70%), linear-gradient(180deg, #f8fbfb 0%, #ffffff 100%)",
        }}
        onMouseEnter={() => setPausedFeatures(true)}
        onMouseLeave={() => setPausedFeatures(false)}
      >
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
                Practice toolkit
              </p>
              <h2 className="display mt-2 text-3xl text-ink md:text-5xl">
                Features that cut filing friction
              </h2>
              <p className="mt-3 text-ink-soft">
                Everything your practice needs around the filings — team chat,
                bulk emails, client onboarding, tasks, and enquiries in one
                glossy desk.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-sea/20 bg-white/90 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_6px_16px_-10px_rgba(15,118,110,0.35)] transition hover:border-sea hover:text-sea"
                aria-label="Previous feature"
                onClick={() =>
                  setFeatureIndex(
                    (i) => (i - 1 + FEATURES.length) % FEATURES.length,
                  )
                }
              >
                ←
              </button>
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-sea/20 bg-white/90 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_6px_16px_-10px_rgba(15,118,110,0.35)] transition hover:border-sea hover:text-sea"
                aria-label="Next feature"
                onClick={() =>
                  setFeatureIndex((i) => (i + 1) % FEATURES.length)
                }
              >
                →
              </button>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap gap-2">
            {FEATURES.map((f, i) => {
              const active = i === featureIndex;
              return (
                <button
                  key={f.title}
                  type="button"
                  onClick={() => setFeatureIndex(i)}
                  style={
                    active
                      ? {
                          background:
                            "linear-gradient(180deg, #16a394 0%, #0f766e 60%, #0b5d56 100%)",
                          boxShadow:
                            "inset 0 1px 1px rgba(255,255,255,0.45), 0 10px 22px -10px rgba(15,118,110,0.6)",
                        }
                      : {
                          background:
                            "linear-gradient(180deg, #ffffff 0%, #f5faf9 100%)",
                          boxShadow:
                            "inset 0 1px 0 rgba(255,255,255,0.95), 0 4px 12px -8px rgba(15,23,42,0.14)",
                        }
                  }
                  className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
                    active
                      ? "border-sea text-white"
                      : "border-sea/15 text-ink-soft hover:border-sea/50 hover:text-ink"
                  }`}
                >
                  {f.title}
                </button>
              );
            })}
          </div>

          <div
            key={feature.title}
            style={{
              background:
                "linear-gradient(145deg, rgba(255,255,255,0.98) 0%, rgba(242,249,248,0.94) 55%, rgba(232,245,243,0.9) 100%)",
              border: "1px solid rgba(15, 118, 110, 0.22)",
              boxShadow:
                "inset 0 2px 3px rgba(255, 255, 255, 0.98), inset 0 -1px 0 rgba(15, 118, 110, 0.08), 0 28px 60px -28px rgba(15, 118, 110, 0.34)",
            }}
            className="gloss-card animate-slide-swap relative mt-6 overflow-hidden rounded-3xl p-7 md:p-10"
          >
            <div className="gloss-shine" aria-hidden />
            {/* Specular top glass highlight */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                top: 0,
                left: "24px",
                right: "24px",
                height: "42%",
                borderRadius: "0 0 9999px 9999px",
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 100%)",
                pointerEvents: "none",
              }}
            />

            <div className="relative z-10 grid gap-8 md:grid-cols-[1.25fr_1fr] md:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="mono rounded-full border border-sea/20 bg-white/85 px-3 py-1 text-xs font-bold text-sea shadow-sm">
                    {String(featureIndex + 1).padStart(2, "0")} /{" "}
                    {String(FEATURES.length).padStart(2, "0")}
                  </span>
                  <span className="rounded-full bg-sea/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-sea">
                    {feature.badge}
                  </span>
                </div>
                <h3 className="display mt-4 text-3xl text-ink md:text-4xl">
                  {feature.title}
                </h3>
                <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-soft md:text-lg">
                  {feature.body}
                </p>
              </div>

              <ul className="space-y-3 rounded-2xl border border-white/90 bg-white/75 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_10px_28px_-18px_rgba(15,118,110,0.3)] backdrop-blur-sm">
                {feature.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-sm font-medium text-ink"
                  >
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sea/15 text-xs font-bold text-sea">
                      ✓
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Subtle progress track */}
            <div className="relative z-10 mt-7 h-1.5 w-full overflow-hidden rounded-full bg-sea/10">
              <div
                style={{
                  width: `${((featureIndex + 1) / FEATURES.length) * 100}%`,
                  background:
                    "linear-gradient(90deg, #0f766e 0%, #14b8a6 100%)",
                }}
                className="h-full rounded-full transition-[width] duration-300"
              />
            </div>
          </div>
        </div>
      </section>

      <section
        id="why-hydratax"
        className="bg-white"
        onMouseEnter={() => setPausedWhy(true)}
        onMouseLeave={() => setPausedWhy(false)}
      >
        <div className="mx-auto max-w-6xl px-4 py-16 md:px-6 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-[0.14em] text-sea">
                Why HydraTax
              </p>
              <h2 className="display mt-2 text-3xl text-ink md:text-5xl">
                What sets Hydra apart
              </h2>
              <p className="mt-3 text-ink-soft">
                Slide through the reasons practices choose Hydra, or jump to a
                head.
              </p>
            </div>
            <div className="flex gap-2">
              {DIFFERENTIATORS.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Why Hydra slide ${i + 1}`}
                  onClick={() => setWhyIndex(i)}
                  className={`h-2.5 rounded-full transition ${
                    i === whyIndex ? "w-8 bg-sea" : "w-2.5 bg-line"
                  }`}
                />
              ))}
            </div>
          </div>

          <div
            key={why.title}
            className="animate-slide-swap mt-10 rounded-2xl border border-line bg-white p-8 md:p-10"
          >
            <p className="mono text-xs text-sea">
              0{whyIndex + 1} · Hydra difference
            </p>
            <h3 className="display mt-3 text-3xl text-ink md:text-4xl">
              {why.title}
            </h3>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink-soft md:text-lg">
              {why.body}
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              {DIFFERENTIATORS.map((d, i) => (
                <button
                  key={d.title}
                  type="button"
                  onClick={() => setWhyIndex(i)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                    i === whyIndex
                      ? "border-sea bg-sea/5 text-ink"
                      : "border-line text-ink-soft hover:border-sea/40"
                  }`}
                >
                  {d.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
