"use client";

import { Button, Skeleton } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { Info, Send } from "lucide-react";
import { useState } from "react";
import { AuthLink } from "@/components/layout/auth-link";
import { useCurrentUser } from "@/hooks/use-current-user";
import type { SampleDetail } from "@/hooks/use-samples";
import { ClearanceRequestModal } from "./clearance-request-modal";

/**
 * The main action on a sample page, depending on who is looking:
 *   - signed out        -> sign in as a producer (comes back here afterwards)
 *   - producer          -> "Request sample clearance" dialog
 *   - rights holder / admin -> a note that only producers can request
 * This only shapes the page; the API refuses requests from anyone but a producer.
 */
export function RequestClearanceCta({ sample }: { sample: SampleDetail }) {
  const session = useCurrentUser();
  const [isOpen, setOpen] = useState(false);

  if (session.isPending) {
    return <Skeleton className="h-11 w-full" />;
  }

  const user = session.data ?? null;

  if (!user) {
    return (
      <div className="space-y-2">
        <AuthLink
          to="login"
          className={buttonVariants({ size: "lg", fullWidth: true })}
        >
          Sign in as a producer to request clearance
        </AuthLink>
        <p className="text-xs text-muted">
          No account?{" "}
          <AuthLink
            to="register"
            query="role=PRODUCER"
            className="font-semibold text-foreground underline underline-offset-4"
          >
            Create a producer account
          </AuthLink>
        </p>
      </div>
    );
  }

  if (user.role !== "PRODUCER") {
    return (
      <p role="note" className="flex gap-2 border-2 border-dashed border-ink p-3 text-sm">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Clearance requests can only be sent from producer accounts.
      </p>
    );
  }

  if (sample.status !== "PUBLISHED") {
    return (
      <p role="note" className="border-2 border-dashed border-ink p-3 text-sm">
        This sample isn&apos;t published, so it can&apos;t be requested.
      </p>
    );
  }

  return (
    <>
      <Button size="lg" fullWidth onPress={() => setOpen(true)}>
        <Send aria-hidden="true" className="size-4" />
        Request sample clearance
      </Button>
      <ClearanceRequestModal sample={sample} isOpen={isOpen} onOpenChange={setOpen} />
    </>
  );
}
