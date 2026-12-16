import { SiteHeader } from "@/components/site-header";
import { getOptionalSession } from "@/server/auth/session";

/** Homepage uses the same fixed public header as every other marketing page. */
export async function LandingHeader() {
  const session = await getOptionalSession().catch(() => null);
  return <SiteHeader signedIn={Boolean(session?.userId)} />;
}
