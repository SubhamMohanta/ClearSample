import { z } from "zod";
import { paginationSchema } from "@/lib/pagination";

export const createDisputeSchema = z.strictObject({
  licensingRequestId: z.uuid(),
  reason: z.string().trim().min(20).max(5000),
});

/**
 * An admin's update to a dispute.
 * Closing a dispute (RESOLVED or DISMISSED) must be explained, and a license
 * can only be revoked as part of resolving a dispute.
 */
export const updateDisputeSchema = z
  .strictObject({
    status: z.enum(["UNDER_REVIEW", "RESOLVED", "DISMISSED"]),
    resolutionNotes: z.string().trim().min(1).max(5000).optional(),
    revokeLicense: z.boolean().default(false),
  })
  .refine((value) => value.status === "UNDER_REVIEW" || value.resolutionNotes !== undefined, {
    path: ["resolutionNotes"],
    message: "Resolution notes are required when closing a dispute.",
  })
  .refine((value) => !value.revokeLicense || value.status === "RESOLVED", {
    path: ["revokeLicense"],
    message: "A license can only be revoked when the dispute is resolved.",
  });

export const listDisputesQuerySchema = paginationSchema.extend({
  status: z.enum(["OPEN", "UNDER_REVIEW", "RESOLVED", "DISMISSED"]).optional(),
});

export type CreateDisputeInput = z.infer<typeof createDisputeSchema>;
export type UpdateDisputeInput = z.infer<typeof updateDisputeSchema>;
export type ListDisputesQuery = z.infer<typeof listDisputesQuerySchema>;
