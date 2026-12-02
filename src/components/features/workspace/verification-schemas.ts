import { z } from "zod";
import type { MyVerification } from "@/hooks/use-verification";

/** Mirrors submitVerificationSchema: a written description of 20–5000 characters. */
export const evidenceFormSchema = z.object({
  evidenceDescription: z
    .string()
    .trim()
    .min(20, "Describe your evidence in at least 20 characters.")
    .max(5000, "Keep the description under 5,000 characters."),
});

export type EvidenceForm = z.output<typeof evidenceFormSchema>;

/**
 * Why a new submission can't be made right now, or null when it can.
 * Mirrors the API, which refuses with 409 in exactly these two cases.
 */
export function submissionBlocker(data: MyVerification): string | null {
  if (data.verificationStatus === "VERIFIED") return "You are verified. There is nothing more to submit.";
  if (data.submissions.some((submission) => submission.status === "PENDING")) {
    return "Your evidence is waiting for an admin's review. You can submit again if it is rejected.";
  }
  return null;
}
