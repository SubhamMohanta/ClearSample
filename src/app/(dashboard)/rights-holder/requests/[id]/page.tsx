import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { RequestDetailView } from "@/components/features/licensing/request-detail-view";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Request" };

type PageProps = { params: Promise<{ id: string }> };

export default async function RightsHolderRequestPage({ params }: PageProps) {
  const { id } = await params;
  await requireWorkspaceUser("RIGHTS_HOLDER", `/rights-holder/requests/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  return <RequestDetailView id={id} party="RIGHTS_HOLDER" />;
}
