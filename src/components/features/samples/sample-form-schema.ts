import { z } from "zod";
import { fromMinorUnits, toMinorUnits } from "@/lib/money";

/*
 * The rights holder's create/edit sample form.
 * Mirrors createSampleSchema / updateSampleSchema (src/modules/samples/samples.schemas.ts):
 *   title 2–150, description 1–5000, genreId (uuid), bpm 20–300 or none,
 *   musicalKey up to 20 or none, mood up to 50 or none, rightsType,
 *   priceMinor 0–1,000,000,000 paise, licensingConditions 1–5000, status.
 * File references are deliberately absent: the API does not accept them
 * from clients until file storage exists.
 */

export const SAMPLE_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type SampleFormStatus = (typeof SAMPLE_STATUSES)[number];

export const RIGHTS_TYPES = ["MASTER", "PUBLISHING", "MASTER_AND_PUBLISHING"] as const;

export const sampleFormSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters.").max(150, "Title must be at most 150 characters."),
  description: z.string().trim().min(1, "Add a short description.").max(5000, "Keep the description under 5,000 characters."),
  genreId: z.string().min(1, "Choose a genre."),
  bpm: z
    .number()
    .int("Use a whole number.")
    .min(20, "BPM must be at least 20.")
    .max(300, "BPM must be at most 300.")
    .optional(),
  musicalKey: z.string().trim().max(20, "Keep the key under 20 characters."),
  mood: z.string().trim().max(50, "Keep the mood under 50 characters."),
  rightsType: z.enum(RIGHTS_TYPES, { message: "Choose which rights this listing covers." }),
  price: z
    .number({ message: "Enter a price." })
    .min(0, "The price can't be negative.")
    .max(fromMinorUnits(1_000_000_000), "That price is above the maximum allowed."),
  licensingConditions: z
    .string()
    .trim()
    .min(1, "Describe the licensing conditions.")
    .max(5000, "Keep the conditions under 5,000 characters."),
  status: z.enum(SAMPLE_STATUSES),
});

export type SampleFormValues = z.input<typeof sampleFormSchema>;
export type SampleFormOutput = z.output<typeof sampleFormSchema>;

/** Fields shared by create and update, in the API's shape. */
function toFields(values: SampleFormOutput, currency: string) {
  return {
    title: values.title,
    description: values.description,
    genreId: values.genreId,
    bpm: values.bpm ?? null,
    musicalKey: values.musicalKey || null,
    mood: values.mood || null,
    rightsType: values.rightsType,
    priceMinor: toMinorUnits(values.price, currency),
    currency,
    licensingConditions: values.licensingConditions,
  };
}

/** Body for POST /samples. A new sample can only be a draft or published. */
export function toCreateSampleBody(values: SampleFormOutput, currency = "INR") {
  return { ...toFields(values, currency), status: values.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT" } as const;
}

/** Body for PATCH /samples/:id. */
export function toUpdateSampleBody(values: SampleFormOutput, currency: string) {
  return { ...toFields(values, currency), status: values.status };
}

/** Maps an API field name to the form field that shows its error. */
export const SAMPLE_SERVER_FIELDS: Record<string, keyof SampleFormOutput> = {
  title: "title",
  description: "description",
  genreId: "genreId",
  bpm: "bpm",
  musicalKey: "musicalKey",
  mood: "mood",
  rightsType: "rightsType",
  priceMinor: "price",
  licensingConditions: "licensingConditions",
  status: "status",
};
