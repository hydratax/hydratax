"use client";

import { usePathname, useRouter } from "next/navigation";

/**
 * Browser-back for the practice desk. Hidden on the dashboard itself.
 * Falls back to /dashboard when there is no in-app history (direct link / refresh).
 */
export function DeskBackButton() {
  const pathname = usePathname();
  const router = useRouter();

  if (!pathname || pathname === "/dashboard") return null;

  return (
    <div className="mb-4">
      <button
        type="button"
        className="btn btn-secondary inline-flex items-center gap-1.5 text-sm"
        onClick={() => {
          if (typeof window !== "undefined" && window.history.length > 1) {
            router.back();
            return;
          }
          router.push("/dashboard");
        }}
      >
        <span aria-hidden>←</span>
        Back
      </button>
    </div>
  );
}
