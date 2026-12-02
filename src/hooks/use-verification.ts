"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Prisma } from "@/generated/prisma/client";
import type { VerificationStatus } from "@/generated/prisma/enums";
import { apiClient, type Serialized } from "@/lib/api-client";
import type { verificationSelect } from "@/modules/verification/verification.repository";

/*
 * Rights-holder verification.
 *   GET  /verification/me  -> { verificationStatus, submissions[] } (newest first)
 *   POST /verification     -> { evidenceDescription }  (20–5000 characters)
 * The API accepts a written description only; evidence file uploads need the
 * storage backend, which is not implemented yet.
 */

export type VerificationSubmission = Serialized<
  Prisma.RightsVerificationGetPayload<{ select: typeof verificationSelect }>
>;

export type MyVerification = {
  verificationStatus: VerificationStatus;
  submissions: VerificationSubmission[];
};

export const verificationKeys = { me: ["verification", "me"] as const };

export function useMyVerification() {
  return useQuery({
    queryKey: verificationKeys.me,
    queryFn: ({ signal }) => apiClient.get<MyVerification>("/api/v1/verification/me", { signal }),
  });
}

export function useSubmitVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { evidenceDescription: string }) =>
      apiClient.post<VerificationSubmission>("/api/v1/verification", input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: verificationKeys.me }),
        // The profile also carries the verification status.
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
      ]),
  });
}
