import { z } from 'zod';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 12;
export const MAX_LIMIT = 100;

/** Coerces query-string values (`?page=2`) with shared defaults and bounds. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

export interface Pagination extends PaginationInput {
  skip: number;
}

export function resolvePagination(input: PaginationInput): Pagination {
  return { ...input, skip: (input.page - 1) * input.limit };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export function paginated<T>(
  items: T[],
  total: number,
  input: PaginationInput
): Paginated<T> {
  const totalPages = Math.ceil(total / input.limit);
  return {
    items,
    page: input.page,
    limit: input.limit,
    total,
    totalPages,
    hasMore: input.page < totalPages,
  };
}
