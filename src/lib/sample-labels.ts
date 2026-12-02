import type { RightsType } from "@/generated/prisma/enums";

/** What a listing lets a producer clear: the recording, the composition, or both. */
export const RIGHTS_TYPE_LABELS: Record<RightsType, { short: string; long: string }> = {
  MASTER: {
    short: "Master",
    long: "Master recording only. Publishing (composition) rights are not included.",
  },
  PUBLISHING: {
    short: "Publishing",
    long: "Publishing (composition) only. Master recording rights are not included.",
  },
  MASTER_AND_PUBLISHING: {
    short: "Master + publishing",
    long: "Both the master recording and the publishing (composition) rights.",
  },
};

/**
 * Page numbers to show in a pagination bar: always the first and last page,
 * the current page and its neighbours, and "ellipsis" for the gaps.
 * 12 pages, current 6 -> [1, "ellipsis", 5, 6, 7, "ellipsis", 12]
 */
export function getPageItems(page: number, totalPages: number): (number | "ellipsis")[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);

  const items: (number | "ellipsis")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) items.push("ellipsis");
  for (let current = start; current <= end; current += 1) items.push(current);
  if (end < totalPages - 1) items.push("ellipsis");
  items.push(totalPages);
  return items;
}
