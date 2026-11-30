import { z } from "zod";

/**
 * Fields a user may change about their own account.
 *
 * `strictObject` rejects unknown properties, so sending `role`, `email` or
 * `accountStatus` here fails validation instead of being silently applied.
 * This is the defence against "mass assignment".
 */
export const updateMeSchema = z.strictObject({
  name: z.string().trim().min(2).max(100),
});

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
