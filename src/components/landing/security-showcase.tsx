import Link from "next/link";

function EncryptionShieldIcon() {
  return (
    <div
      style={{
        background: "linear-gradient(180deg, #f0fdfa 0%, #e0f2fe 100%)",
        border: "1px solid rgba(15, 118, 110, 0.18)",
        boxShadow:
          "inset 0 2px 0 rgba(255,255,255,0.9), 0 12px 24px -14px rgba(15,118,110,0.35)",
      }}
      className="flex h-16 w-16 items-center justify-center rounded-2xl"
      aria-hidden="true"
    >
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 2.5L4.5 5.8V11.5C4.5 16.4 7.7 20.6 12 22C16.3 20.6 19.5 16.4 19.5 11.5V5.8L12 2.5Z"
          fill="#0f766e"
          fillOpacity="0.14"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="11" r="2.2" stroke="#0f766e" strokeWidth="1.8" />
        <path
          d="M12 13.2V16"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function PrivateDataIcon() {
  return (
    <div
      style={{
        background: "linear-gradient(180deg, #f0fdfa 0%, #e0f2fe 100%)",
        border: "1px solid rgba(15, 118, 110, 0.18)",
        boxShadow:
          "inset 0 2px 0 rgba(255,255,255,0.9), 0 12px 24px -14px rgba(15,118,110,0.35)",
      }}
      className="flex h-16 w-16 items-center justify-center rounded-2xl"
      aria-hidden="true"
    >
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
        <path
          d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M14.12 14.12a3 3 0 1 1-4.24-4.24"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <line
          x1="2"
          y1="2"
          x2="22"
          y2="22"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function AccessControlIcon() {
  return (
    <div
      style={{
        background: "linear-gradient(180deg, #f0fdfa 0%, #e0f2fe 100%)",
        border: "1px solid rgba(15, 118, 110, 0.18)",
        boxShadow:
          "inset 0 2px 0 rgba(255,255,255,0.9), 0 12px 24px -14px rgba(15,118,110,0.35)",
      }}
      className="flex h-16 w-16 items-center justify-center rounded-2xl"
      aria-hidden="true"
    >
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
        <circle
          cx="9.5"
          cy="8"
          r="3.2"
          fill="#0f766e"
          fillOpacity="0.14"
          stroke="#0f766e"
          strokeWidth="1.8"
        />
        <path
          d="M3.5 19.5c0-3 2.7-5 6-5s6 2 6 5"
          stroke="#0f766e"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M15.5 11.5l1.8 1.8 3.7-3.8"
          stroke="#0f766e"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

const SECURITY_CARDS = [
  {
    title: "Bank-grade encryption",
    body: "AES-256 encryption at rest and TLS in transit for bank statements, Government Gateway credentials and tax returns.",
    icon: <EncryptionShieldIcon />,
  },
  {
    title: "Your data stays private",
    body: "Your financial records are never sold, never shared with third parties, and never used to train AI models. Ever.",
    icon: <PrivateDataIcon />,
  },
  {
    title: "UK GDPR & strict access",
    body: "Scoped per-client access, role-based staff controls, full audit trails, and built-in UK GDPR export and deletion rights.",
    icon: <AccessControlIcon />,
  },
] as const;

export function SecurityShowcase() {
  return (
    <section
      aria-label="Security and privacy commitment"
      style={{ backgroundColor: "#ffffff" }}
      className="py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sea">
            Security &amp; trust
          </p>
          <h2 className="display mt-2 text-3xl text-ink md:text-5xl">
            Security and privacy built for UK tax.
          </h2>
          <p className="mt-3 text-base text-ink-soft md:text-lg">
            Built by UK accountants. Designed for practices, directors and
            individuals.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {SECURITY_CARDS.map((card) => (
            <article
              key={card.title}
              style={{
                background:
                  "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
                border: "1px solid #e2e8f0",
                boxShadow:
                  "inset 0 1px 0 rgba(255,255,255,0.98), 0 18px 42px -28px rgba(15,23,42,0.16)",
                padding: "2rem 1.75rem",
              }}
              className="gloss-card relative flex flex-col items-center overflow-hidden rounded-3xl text-center transition duration-300 hover:-translate-y-1"
            >
              <div className="gloss-shine" aria-hidden />
              {card.icon}
              <h3 className="display mt-6 text-xl font-semibold text-ink">
                {card.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                {card.body}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-10 text-center">
          <Link
            href="/legal/security"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-ink transition hover:text-sea"
          >
            <span>Read more on our security page</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
