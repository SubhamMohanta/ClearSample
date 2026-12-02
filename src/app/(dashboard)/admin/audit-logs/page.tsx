import type { Metadata } from "next";
import { Suspense } from "react";
import { AuditLogViewer } from "@/components/features/admin/audit-log-viewer";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Audit log" };

export default async function AdminAuditLogsPage() {
  await requireWorkspaceUser("ADMIN", "/admin/audit-logs");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Admin workspace"
        title="Audit log."
        description="Every important action, newest first."
      />
      <Suspense fallback={<BrutalistLoader size="sm" label="LOADING AUDIT LOG..." />}>
        <AuditLogViewer />
      </Suspense>
    </>
  );
}
