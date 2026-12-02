import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { RequestDetailView } from "@/components/features/licensing/request-detail-view";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Request" };

type PageProps = { params: Promise<{ id: string }> };

export default async function ProducerRequestPage({ params }: PageProps) {
  const { id } = await params;
  await requireWorkspaceUser("PRODUCER", `/producer/requests/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  return <RequestDetailView id={id} party="PRODUCER" />;
}
