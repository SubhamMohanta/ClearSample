import { BrutalistLoader } from "@/components/ui/brutalist-loader";

/** Shown inside the workspace shell while one of its pages loads. */
export default function ProducerLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <BrutalistLoader label="LOADING PRODUCER WORKSPACE..." />
    </div>
  );
}
