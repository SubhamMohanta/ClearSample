import { z } from "zod";
import { paginationSchema } from "@/lib/pagination";

/** Prices are whole numbers of minor units (paise): 49900 means ₹499.00. */
export const priceMinorSchema = z.number().int().min(0).max(1_000_000_000);

const sampleFields = {
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().min(1).max(5000),
  genreId: z.uuid(),
  bpm: z.number().int().min(20).max(300).nullable().optional(),
  musicalKey: z.string().trim().min(1).max(20).nullable().optional(),
  mood: z.string().trim().min(1).max(50).nullable().optional(),
  rightsType: z.enum(["MASTER", "PUBLISHING", "MASTER_AND_PUBLISHING"]),
  priceMinor: priceMinorSchema,
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, "Currency must be a three-letter code such as INR."),
  licensingConditions: z.string().trim().min(1).max(5000),
};

/**
 * Input for creating a sample.
 *
 * File references are not accepted from the client: uploads are not
 * implemented yet, and letting callers type arbitrary references would store
 * pointers to files that do not exist. `rightsHolderId` is not accepted
 * either; the owner is always the logged-in rights holder.
 */
export const createSampleSchema = z.strictObject({
  ...sampleFields,
  currency: sampleFields.currency.default("INR"),
  // A new sample can be saved as a draft or published straight away.
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
});

export const updateSampleSchema = z
  .strictObject({
    ...sampleFields,
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

export const SAMPLE_SORT_OPTIONS = [
  "newest",
  "oldest",
  "price_asc",
  "price_desc",
  "bpm_asc",
  "bpm_desc",
  "title",
] as const;

/** Query string of GET /api/v1/samples. Everything arrives as text, hence `coerce`. */
export const listSamplesQuerySchema = paginationSchema
  .extend({
    q: z.string().trim().min(1).max(100).optional(),
    genre: z.string().trim().min(1).max(50).optional(),
    minBpm: z.coerce.number().int().min(0).optional(),
    maxBpm: z.coerce.number().int().min(0).optional(),
    key: z.string().trim().min(1).max(20).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
    // mine=true lists the caller's own samples (rights holders only).
    mine: z.enum(["true", "false"]).default("false"),
    sort: z.enum(SAMPLE_SORT_OPTIONS).default("newest"),
  })
  .refine(
    (query) =>
      query.minBpm === undefined || query.maxBpm === undefined || query.minBpm <= query.maxBpm,
    { path: ["minBpm"], message: "minBpm cannot be greater than maxBpm." },
  )
  .refine(
    (query) =>
      query.minPrice === undefined ||
      query.maxPrice === undefined ||
      query.minPrice <= query.maxPrice,
    { path: ["minPrice"], message: "minPrice cannot be greater than maxPrice." },
  );

export type CreateSampleInput = z.infer<typeof createSampleSchema>;
export type UpdateSampleInput = z.infer<typeof updateSampleSchema>;
export type ListSamplesQuery = z.infer<typeof listSamplesQuerySchema>;
