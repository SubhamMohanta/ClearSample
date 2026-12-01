import { QueryClient } from "@tanstack/react-query";
import { isApiError } from "@/lib/api-client";

/**
 * TanStack Query configuration shared by the whole app.
 *
 * - staleTime: data younger than 30 seconds is reused instead of refetched,
 *   which keeps navigation between pages instant.
 * - retry: 4xx answers (validation, not logged in, forbidden, not found,
 *   conflict) are final, so retrying would only delay the error message.
 *   Network failures and 5xx errors are retried twice.
 * - Mutations are never retried automatically: repeating a POST could, for
 *   example, send the same offer twice.
 */
function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (isApiError(error) && error.isClientError) return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

/**
 * Returns the query client.
 * On the server a new client is made for every request, so one user's data
 * can never leak into another user's page. In the browser one client is
 * reused, so the cache survives re-renders and navigation.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
