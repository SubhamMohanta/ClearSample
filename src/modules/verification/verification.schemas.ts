import { z } from "zod";
import { paginationSchema } from "@/lib/pagination";

/**
 * A rights holder's verification submission.
 * Only a written description is accepted for now: evidence file uploads need
 * the storage backend, which is not implemented yet.
 */
export const submitVerificationSchema = z.strictObject({
  evidenceDescription: z.string().trim().min(20).max(5000),
});

/** An admin's decision. A rejection must explain why, so the applicant can respond. */
export const reviewVerificationSchema = z
  .strictObject({
    decision: z.enum(["APPROVED", "REJECTED"]),
    reviewNotes: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((value) => value.decision === "APPROVED" || value.reviewNotes !== undefined, {
    path: ["reviewNotes"],
    message: "Review notes are required when rejecting a verification.",
  });

export const listVerificationsQuerySchema = paginationSchema.extend({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
});

export type SubmitVerificationInput = z.infer<typeof submitVerificationSchema>;
export type ReviewVerificationInput = z.infer<typeof reviewVerificationSchema>;
export type ListVerificationsQuery = z.infer<typeof listVerificationsQuerySchema>;
