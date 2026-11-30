import { z } from "zod";
import { paginationSchema } from "@/lib/pagination";
import { priceMinorSchema } from "@/modules/samples/samples.schemas";

/**
 * Input for a new licensing request. The producer, the currency, the initial
 * status and the expiry date are all decided by the server.
 */
export const createLicensingRequestSchema = z.strictObject({
  sampleId: z.uuid(),
  intendedUsage: z.string().trim().min(10).max(2000),
  projectDescription: z.string().trim().min(10).max(5000),
  requestedLicenseType: z.enum(["NON_EXCLUSIVE", "EXCLUSIVE"]),
  proposedPriceMinor: priceMinorSchema,
});

/**
 * The statuses a client may ask for directly.
 * OFFER_SENT and COUNTER_OFFERED are missing on purpose: they only happen as
 * a result of creating an offer (POST /api/v1/offers). EXPIRED is set by the
 * system only.
 */
export const changeStatusSchema = z.strictObject({
  status: z.enum(["UNDER_REVIEW", "APPROVED", "REJECTED", "CANCELLED"]),
  reason: z.string().trim().min(1).max(1000).optional(),
});

export const listLicensingRequestsQuerySchema = paginationSchema.extend({
  status: z
    .enum([
      "PENDING",
      "UNDER_REVIEW",
      "OFFER_SENT",
      "COUNTER_OFFERED",
      "APPROVED",
      "REJECTED",
      "CANCELLED",
      "EXPIRED",
    ])
    .optional(),
});

export const createOfferSchema = z.strictObject({
  licensingRequestId: z.uuid(),
  amountMinor: priceMinorSchema,
  terms: z.string().trim().min(10).max(5000),
});

export type CreateLicensingRequestInput = z.infer<typeof createLicensingRequestSchema>;
export type ChangeStatusInput = z.infer<typeof changeStatusSchema>;
export type ListLicensingRequestsQuery = z.infer<typeof listLicensingRequestsQuerySchema>;
export type CreateOfferInput = z.infer<typeof createOfferSchema>;
