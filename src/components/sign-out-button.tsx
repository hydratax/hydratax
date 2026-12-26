"use client";

import { useTransition } from "react";
import { signOutSupabase } from "@/server/actions/auth";

export function SignOutButton({
  className,
  next,
}: {
  className?: string;
  next?: string;
}) {
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      className={className ?? "btn btn-secondary text-sm"}
      disabled={pending}
      onClick={() => {
        start(async () => {
          if (!next) {
            await signOutSupabase();
            return;
          }
          const form = new FormData();
          form.set("next", next);
          await signOutSupabase(form);
        });
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
