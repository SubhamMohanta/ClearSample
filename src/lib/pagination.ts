import { z } from "zod";

/**
 * Pagination shared by every list endpoint.
 *
 * Clients send ?page=1&pageSize=20. The page size is capped so that nobody
 * can ask the database for a million rows in one request.
 */
export const MAX_PAGE_SIZE = 50;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

export type Pagination = z.infer<typeof paginationSchema>;

/** Converts page numbers into the skip/take values Prisma expects. */
export function toSkipTake({ page, pageSize }: Pagination): { skip: number; take: number } {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

/** Builds the `meta` block returned alongside a page of results. */
export function paginationMeta({ page, pageSize }: Pagination, total: number): PaginationMeta {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

/** A page of results plus the information needed to request other pages. */
export type Page<T> = { items: T[]; meta: PaginationMeta };
