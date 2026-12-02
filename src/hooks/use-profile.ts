"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Prisma } from "@/generated/prisma/client";
import { apiClient, type Serialized } from "@/lib/api-client";
import type { producerProfileSelect, rightsHolderProfileSelect } from "@/modules/profiles/profiles.repository";
import type {
  UpdateProducerProfileInput,
  UpdateRightsHolderProfileInput,
} from "@/modules/profiles/profiles.schemas";

/*
 * The caller's marketplace profile.
 *   GET   /profiles/me -> { type: "PRODUCER" | "RIGHTS_HOLDER", profile }
 *   PATCH /profiles/me -> fields depend on the caller's role (strict schemas)
 * Admins have no marketplace profile (404).
 */

export type ProducerProfile = Serialized<Prisma.ProducerProfileGetPayload<{ select: typeof producerProfileSelect }>>;
export type RightsHolderProfile = Serialized<
  Prisma.RightsHolderProfileGetPayload<{ select: typeof rightsHolderProfileSelect }>
>;

export type MyProfile =
  | { type: "PRODUCER"; profile: ProducerProfile }
  | { type: "RIGHTS_HOLDER"; profile: RightsHolderProfile };

export const profileKeys = { me: ["profile", "me"] as const };

export function useMyProfile() {
  return useQuery({
    queryKey: profileKeys.me,
    queryFn: ({ signal }) => apiClient.get<MyProfile>("/api/v1/profiles/me", { signal }),
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProducerProfileInput | UpdateRightsHolderProfileInput) =>
      apiClient.patch<MyProfile>("/api/v1/profiles/me", input),
    onSuccess: (updated) => queryClient.setQueryData(profileKeys.me, updated),
    onSettled: () => queryClient.invalidateQueries({ queryKey: profileKeys.me }),
  });
}
