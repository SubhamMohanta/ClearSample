"use client";

import { AlertDialog, Button, Chip, toast } from "@heroui/react";
import { Plus } from "lucide-react";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { FilterLinks, WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import {
  type CatalogueSample,
  type OwnSampleStatus,
  useDeleteSample,
  useMySamples,
  useUpdateSample,
} from "@/hooks/use-samples";
import { useMyVerification } from "@/hooks/use-verification";
import { getErrorMessage } from "@/lib/api-client";
import { formatPrice } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { formatDateTime } from "@/components/features/licensing/offer-thread";
import { CataloguePagination } from "./catalogue-pagination";
import { SampleFormModal } from "./sample-form-modal";

const STATUS_CHIP: Record<OwnSampleStatus, { label: string; color: "default" | "success" | "warning" }> = {
  DRAFT: { label: "Draft", color: "default" },
  PUBLISHED: { label: "Published", color: "success" },
  ARCHIVED: { label: "Archived", color: "warning" },
};

type PendingAction = { kind: "archive" | "restore" | "delete"; sample: CatalogueSample };

/** The rights holder's own samples: list, create/edit, archive/restore and delete. */
export function OwnSamples() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawStatus = searchParams.get("status");
  const status = (["DRAFT", "PUBLISHED", "ARCHIVED"] as const).find((value) => value === rawStatus);
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  const samples = useMySamples({ status, page });
  const verification = useMyVerification();
  const updateSample = useUpdateSample();
  const deleteSample = useDeleteSample();

  const [editing, setEditing] = useState<CatalogueSample | null>(null);
  const [isFormOpen, setFormOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const hrefFor = (value: string, nextPage = 1) => {
    const params = new URLSearchParams();
    if (value !== "ALL") params.set("status", value);
    if (nextPage > 1) params.set("page", String(nextPage));
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const openForm = (sample: CatalogueSample | null) => {
    setEditing(sample);
    setFormOpen(true);
  };

  const runPending = async () => {
    if (!pending) return;
    const { kind, sample } = pending;
    try {
      if (kind === "delete") await deleteSample.mutateAsync(sample.id);
      else await updateSample.mutateAsync({ id: sample.id, input: { status: kind === "archive" ? "ARCHIVED" : "DRAFT" } });
      const message =
        kind === "delete"
          ? `Deleted "${sample.title}".`
          : kind === "archive"
            ? `Archived "${sample.title}".`
            : `Restored "${sample.title}" as a draft.`;
      setAnnouncement(message);
      toast.success(message);
    } catch (error) {
      toast.danger(getErrorMessage(error));
    } finally {
      setPending(null);
    }
  };

  return (
    <>
      <WorkspacePageHeader
        eyebrow="Rights holder workspace"
        title="Samples."
        description="Everything you list. Drafts stay private; published samples appear in the catalogue."
        actions={
          <Button onPress={() => openForm(null)}>
            <Plus aria-hidden="true" className="size-4" />
            New sample
          </Button>
        }
      />

      <FilterLinks
        label="Filter samples by status"
        active={status ?? "ALL"}
        hrefFor={(value) => hrefFor(value)}
        options={[
          { value: "ALL", label: "All" },
          { value: "DRAFT", label: "Drafts" },
          { value: "PUBLISHED", label: "Published" },
          { value: "ARCHIVED", label: "Archived" },
        ]}
      />

      <QueryView
        query={samples}
        loadingLabel="LOADING SAMPLES..."
        errorTitle="Couldn't load your samples"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyPanel title={status ? `No ${STATUS_CHIP[status].label.toLowerCase()} samples` : "No samples yet"}>
            <p>Create your first listing. You can keep it as a draft until you are ready.</p>
            <Button variant="secondary" onPress={() => openForm(null)}>
              New sample
            </Button>
          </EmptyPanel>
        }
      >
        {(data) => (
          <div className="space-y-6">
            <div role="region" aria-label="Your samples" tabIndex={0} className="overflow-x-auto border-2 border-ink outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <table className="w-full min-w-[50rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-ink bg-default">
                    {["Title", "Status", "Genre", "BPM · Key", "Price", "Updated", "Actions"].map((heading) => (
                      <th key={heading} scope="col" className="px-3 py-2 text-start caps">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((sample) => {
                    const chip = STATUS_CHIP[sample.status];
                    return (
                      <tr key={sample.id} className="border-b-2 border-ink last:border-b-0">
                        <td className="px-3 py-3 font-semibold">
                          {sample.status === "PUBLISHED" ? (
                            <NextLink href={ROUTES.sample(sample.id)} className="underline-offset-4 hover:underline">
                              {sample.title}
                            </NextLink>
                          ) : (
                            sample.title
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <Chip color={chip.color} variant="soft" size="sm">
                            <Chip.Label>{chip.label}</Chip.Label>
                          </Chip>
                        </td>
                        <td className="px-3 py-3">{sample.genre.name}</td>
                        <td className="px-3 py-3 font-data text-xs">
                          {sample.bpm ?? "—"} · {sample.musicalKey ?? "—"}
                        </td>
                        <td className="px-3 py-3 font-data">{formatPrice(sample.priceMinor, sample.currency)}</td>
                        <td className="px-3 py-3 font-data text-xs text-muted">{formatDateTime(sample.updatedAt)}</td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" aria-label={`Edit ${sample.title}`} onPress={() => openForm(sample)}>
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label={`${sample.status === "ARCHIVED" ? "Restore" : "Archive"} ${sample.title}`}
                              onPress={() => setPending({ kind: sample.status === "ARCHIVED" ? "restore" : "archive", sample })}
                            >
                              {sample.status === "ARCHIVED" ? "Restore" : "Archive"}
                            </Button>
                            <Button size="sm" variant="danger-soft" aria-label={`Delete ${sample.title}`} onPress={() => setPending({ kind: "delete", sample })}>
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <CataloguePagination meta={data.meta} onPageChange={(next) => router.push(hrefFor(status ?? "ALL", next))} />
          </div>
        )}
      </QueryView>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <SampleFormModal
        sample={editing}
        isOpen={isFormOpen}
        onOpenChange={setFormOpen}
        verificationStatus={verification.data?.verificationStatus}
      />

      <AlertDialog.Backdrop isOpen={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[440px]">
            <AlertDialog.Header>
              <AlertDialog.Icon status={pending?.kind === "delete" ? "danger" : "warning"} />
              <AlertDialog.Heading>
                {pending?.kind === "delete" ? "Delete this sample?" : pending?.kind === "archive" ? "Archive this sample?" : "Restore this sample?"}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p className="text-sm">
                {pending?.kind === "delete"
                  ? `"${pending.sample.title}" disappears from your list and the catalogue. Existing requests and licenses keep their record.`
                  : pending?.kind === "archive"
                    ? `"${pending?.sample.title}" is hidden from the catalogue. You can restore it later.`
                    : `"${pending?.sample.title}" comes back as a draft. Publish it again from Edit.`}
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="secondary">
                Keep it
              </Button>
              <Button
                variant={pending?.kind === "delete" ? "danger" : "primary"}
                isPending={updateSample.isPending || deleteSample.isPending}
                onPress={() => void runPending()}
              >
                {pending?.kind === "delete" ? "Delete" : pending?.kind === "archive" ? "Archive" : "Restore"}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
