import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { HydraLoader } from "@/components/ui/hydra-loader";

export const dynamic = "force-dynamic";

export default function PracticeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<HydraLoader fullscreen />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
