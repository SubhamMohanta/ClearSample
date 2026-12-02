"use client";

import { Button } from "@heroui/react";
import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { getErrorMessage } from "@/lib/api-client";
import { BrutalistLoader } from "./brutalist-loader";

type QueryLike<T> = {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  data: T | undefined;
  refetch: () => unknown;
};

/**
 * The three non-happy states every data view needs, in one place:
 *   loading  -> BrutalistLoader with `loadingLabel`
 *   error    -> message + "Try again" (only when there is nothing to show)
 *   empty    -> `empty`, when `isEmpty(data)` says so
 * Otherwise renders `children(data)`.
 */
export function QueryView<T>({
  query,
  loadingLabel,
  errorTitle = "Couldn't load this",
  isEmpty,
  empty,
  children,
}: {
  query: QueryLike<T>;
  loadingLabel: string;
  errorTitle?: string;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) {
    return (
      <div className="flex justify-center py-10">
        <BrutalistLoader size="sm" label={loadingLabel} />
      </div>
    );
  }

  if (query.isError && query.data === undefined) {
    return <ErrorPanel title={errorTitle} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data as T;
  if (isEmpty?.(data) && empty) return <>{empty}</>;
  return <>{children(data)}</>;
}

export function ErrorPanel({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-4 border-2 border-ink p-5">
      <p className="caps">{title}</p>
      <p className="text-sm text-muted">{getErrorMessage(error)}</p>
      <Button onPress={onRetry}>
        <RotateCcw aria-hidden="true" className="size-4" />
        Try again
      </Button>
    </div>
  );
}

export function EmptyPanel({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="space-y-3 border-2 border-dashed border-ink p-5">
      <p className="caps">{title}</p>
      {children ? <div className="space-y-3 text-sm text-muted">{children}</div> : null}
    </div>
  );
}
