import { z } from "zod";
import { fromMinorUnits, toMinorUnits } from "@/lib/money";

/*
 * Browser-side validation mirroring the backend:
 *   createOfferSchema   amountMinor 0–1,000,000,000 paise, terms 10–5000 characters
 *   changeStatusSchema  reason optional, 1–1000 characters
 */

export const offerFormSchema = z.object({
  amount: z
    .number({ message: "Enter the price you propose." })
    .min(0, "The price can't be negative.")
    .max(fromMinorUnits(1_000_000_000), "That price is above the maximum allowed."),
  terms: z
    .string()
    .trim()
    .min(10, "Describe the terms in at least 10 characters.")
    .max(5000, "Keep the terms under 5,000 characters."),
});

export type OfferFormValues = z.input<typeof offerFormSchema>;
export type OfferFormOutput = z.output<typeof offerFormSchema>;

export function toOfferBody(values: OfferFormOutput, currency: string) {
  return { amountMinor: toMinorUnits(values.amount, currency), terms: values.terms };
}

/** An optional note sent with reject/cancel. Empty means "no reason given". */
export const reasonSchema = z.string().trim().max(1000, "Keep the reason under 1,000 characters.");

export function toReason(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}
