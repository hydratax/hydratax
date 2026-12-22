import { HydraLoader } from "@/components/ui/hydra-loader";

/** Root loading boundary: any page that is still streaming shows the HydraTax loader. */
export default function RootLoading() {
  return <HydraLoader fullscreen />;
}
