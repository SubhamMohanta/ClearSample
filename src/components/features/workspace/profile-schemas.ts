import { z } from "zod";

/*
 * Mirrors updateProducerProfileSchema / updateRightsHolderProfileSchema
 * (src/modules/profiles/profiles.schemas.ts). An empty biography is sent as
 * null, which clears it.
 */

const biography = z.string().trim().max(2000, "Keep the bio under 2,000 characters.");

export const producerProfileFormSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(100, "Display name must be at most 100 characters."),
  biography,
  preferredGenreIds: z.array(z.string()).max(10, "Choose up to 10 genres."),
});

export const rightsHolderProfileFormSchema = z.object({
  organizationName: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters.")
    .max(150, "Organization name must be at most 150 characters."),
  biography,
});

export type ProducerProfileForm = z.output<typeof producerProfileFormSchema>;
export type RightsHolderProfileForm = z.output<typeof rightsHolderProfileFormSchema>;

export function toProducerProfileBody(values: ProducerProfileForm) {
  return {
    displayName: values.displayName,
    biography: values.biography || null,
    preferredGenreIds: values.preferredGenreIds,
  };
}

export function toRightsHolderProfileBody(values: RightsHolderProfileForm) {
  return { organizationName: values.organizationName, biography: values.biography || null };
}
