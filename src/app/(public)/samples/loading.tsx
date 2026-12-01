import { BrutalistLoader } from "@/components/ui/brutalist-loader";

/** Shown inside the site frame while /samples or a sample page is being prepared. */
export default function SamplesLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <BrutalistLoader label="LOADING CATALOGUE..." />
    </div>
  );
}
