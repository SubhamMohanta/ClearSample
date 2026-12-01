import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SampleDetailView } from "@/components/features/samples/sample-detail-view";

export const metadata: Metadata = { title: "Sample" };

type SamplePageProps = { params: Promise<{ id: string }> };

/**
 * /samples/[id]. Sample ids are UUIDs, so anything else is a 404 straight
 * away. The sample itself loads in the browser through useSample, which
 * handles loading, "not found" and error states.
 */
export default async function SamplePage({ params }: SamplePageProps) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  return <SampleDetailView id={id} />;
}
