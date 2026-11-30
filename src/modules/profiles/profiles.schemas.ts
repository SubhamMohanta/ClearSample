import { z } from "zod";

const biographySchema = z.string().trim().max(2000).nullable();

/** Fields a producer may change on their own profile. */
export const updateProducerProfileSchema = z.strictObject({
  displayName: z.string().trim().min(2).max(100).optional(),
  biography: biographySchema.optional(),
  preferredGenreIds: z.array(z.uuid()).max(10).optional(),
});

/**
 * Fields a rights holder may change on their own profile.
 * `verificationStatus` is intentionally absent: only an admin decision on a
 * verification submission can change it.
 */
export const updateRightsHolderProfileSchema = z.strictObject({
  organizationName: z.string().trim().min(2).max(150).optional(),
  biography: biographySchema.optional(),
});

export type UpdateProducerProfileInput = z.infer<typeof updateProducerProfileSchema>;
export type UpdateRightsHolderProfileInput = z.infer<typeof updateRightsHolderProfileSchema>;
