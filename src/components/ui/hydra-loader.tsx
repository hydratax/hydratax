/**
 * Branded page loader: the HydraTax emblem on a white disc, with a teal ring
 * turning around it and a soft breathing pulse. Use for every loading state so
 * a page never shows a blank screen while it fetches.
 */
export function HydraLoader({
  label = "Loading",
  fullscreen = false,
}: {
  label?: string;
  fullscreen?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex w-full items-center justify-center bg-paper ${
        fullscreen ? "fixed inset-0 z-[60]" : "min-h-[60vh] py-16"
      }`}
    >
      <div className="flex flex-col items-center gap-5">
        <div className="relative h-28 w-28">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-[3px] border-sea/15 border-t-sea animate-spin"
          />
          <span
            aria-hidden="true"
            className="absolute inset-3 rounded-full bg-white shadow-[0_12px_30px_-12px_rgba(15,118,110,0.45)] animate-pulse"
          />
          <img
            src="/brand/logo.png"
            alt=""
            aria-hidden="true"
            width={96}
            height={96}
            className="absolute inset-4 h-20 w-20 rounded-full object-contain animate-pulse"
          />
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">
          {label}
        </p>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}
