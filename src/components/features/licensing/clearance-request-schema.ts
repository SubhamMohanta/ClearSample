import { z } from "zod";
import { fromMinorUnits, toMinorUnits } from "@/lib/money";

/*
 * Browser-side validation for the "Request sample clearance" form.
 * Mirrors createLicensingRequestSchema (src/modules/licensing/licensing.schemas.ts):
 *   intendedUsage         10–2000 characters
 *   projectDescription    10–5000 characters
 *   requestedLicenseType  NON_EXCLUSIVE | EXCLUSIVE
 *   proposedPriceMinor    whole paise, 0 – 1,000,000,000
 * The form takes the price in rupees; toRequestBody converts it to paise.
 * The server validates everything again.
 */

const MAX_PRICE_MINOR = 1_000_000_000;

export const LICENSE_TYPES = [
  {
    value: "NON_EXCLUSIVE",
    label: "Non-exclusive",
    description: "The rights holder may also license this sample to others.",
  },
  {
    value: "EXCLUSIVE",
    label: "Exclusive",
    description: "You ask to be the only one licensed to use this sample.",
  },
] as const;

export const clearanceRequestSchema = z.object({
  intendedUsage: z
    .string()
    .trim()
    .min(10, "Describe how you'll use the sample in at least 10 characters.")
    .max(2000, "Keep the intended usage under 2,000 characters."),
  projectDescription: z
    .string()
    .trim()
    .min(10, "Describe your project in at least 10 characters.")
    .max(5000, "Keep the project description under 5,000 characters."),
  requestedLicenseType: z.enum(["NON_EXCLUSIVE", "EXCLUSIVE"], { message: "Choose a license type." }),
  proposedPrice: z
    .number({ message: "Enter the price you propose." })
    .min(0, "The price can't be negative.")
    .max(fromMinorUnits(MAX_PRICE_MINOR), "That price is above the maximum allowed."),
});

export type ClearanceRequestValues = z.input<typeof clearanceRequestSchema>;
export type ClearanceRequestOutput = z.output<typeof clearanceRequestSchema>;

/** The exact body POST /api/v1/licensing-requests expects. */
export function toRequestBody(sampleId: string, values: ClearanceRequestOutput, currency: string) {
  return {
    sampleId,
    intendedUsage: values.intendedUsage,
    projectDescription: values.projectDescription,
    requestedLicenseType: values.requestedLicenseType,
    proposedPriceMinor: toMinorUnits(values.proposedPrice, currency),
  };
}
