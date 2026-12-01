"use client";

import { Pagination } from "@heroui/react";
import type { PaginationMeta } from "@/lib/pagination";
import { getPageItems } from "@/lib/sample-labels";

/** Page controls driven by the API's pagination `meta`. Hidden when there is one page. */
export function CataloguePagination({
  meta,
  onPageChange,
}: {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
}) {
  if (meta.totalPages <= 1) return null;

  const first = (meta.page - 1) * meta.pageSize + 1;
  const last = Math.min(meta.page * meta.pageSize, meta.total);

  return (
    <Pagination className="flex-wrap gap-3">
      <Pagination.Summary className="font-data text-xs">
        {first}–{last} of {meta.total}
      </Pagination.Summary>
      <Pagination.Content>
        <Pagination.Item>
          <Pagination.Previous isDisabled={meta.page <= 1} onPress={() => onPageChange(meta.page - 1)}>
            <Pagination.PreviousIcon />
            <span>Previous</span>
          </Pagination.Previous>
        </Pagination.Item>
        {getPageItems(meta.page, meta.totalPages).map((item, index) =>
          item === "ellipsis" ? (
            <Pagination.Item key={`ellipsis-${index}`}>
              <Pagination.Ellipsis />
            </Pagination.Item>
          ) : (
            <Pagination.Item key={item}>
              <Pagination.Link
                isActive={item === meta.page}
                aria-label={`Page ${item}`}
                onPress={() => onPageChange(item)}
              >
                {item}
              </Pagination.Link>
            </Pagination.Item>
          ),
        )}
        <Pagination.Item>
          <Pagination.Next
            isDisabled={meta.page >= meta.totalPages}
            onPress={() => onPageChange(meta.page + 1)}
          >
            <span>Next</span>
            <Pagination.NextIcon />
          </Pagination.Next>
        </Pagination.Item>
      </Pagination.Content>
    </Pagination>
  );
}
