import { BrutalistLoader } from "@/components/ui/brutalist-loader";

/** Shown while any route without a closer loading screen is being prepared. */
export default function RootLoading() {
  return <BrutalistLoader variant="fullscreen" size="lg" label="LOADING CLEARSAMPLE..." />;
}
