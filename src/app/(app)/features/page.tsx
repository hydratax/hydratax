import { requireSession } from "@/server/auth/session";
import { FeatureMindMap } from "@/components/learnerbee/feature-mind-map";

export const metadata = {
  title: "Feature Map — HydraTax",
};

export default async function FeaturesPage() {
  await requireSession("/features");
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <FeatureMindMap />
    </div>
  );
}
