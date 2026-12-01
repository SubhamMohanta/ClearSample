import { Skeleton } from "@heroui/react";

/** Shown while a workspace checks the session and loads. */
export default function WorkspaceLoading() {
  return (
    <div className="flex min-h-dvh flex-col sm:p-4 lg:p-6">
      <div
        role="status"
        aria-label="Loading your workspace"
        className="mx-auto flex w-full max-w-7xl flex-1 border-ink bg-surface sm:border-2"
      >
        <div className="hidden w-64 shrink-0 space-y-4 border-e-2 border-ink p-5 md:block">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-24" />
        </div>
        <div className="flex-1 space-y-6 p-5 sm:p-8 lg:p-10">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-16 w-2/3" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    </div>
  );
}
