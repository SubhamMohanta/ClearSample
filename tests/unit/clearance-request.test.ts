import { describe, expect, it } from "vitest";
import { clearanceRequestSchema, toRequestBody } from "@/components/features/licensing/clearance-request-schema";
import { createLicensingRequestSchema } from "@/modules/licensing/licensing.schemas";

const SAMPLE_ID = "4f2c1a9e-8b7d-4c3e-9f1a-2b3c4d5e6f70";

const valid = {
  intendedUsage: "Chopped vocal hook in one chorus",
  projectDescription: "Independent EP, five tracks, streaming release",
  requestedLicenseType: "NON_EXCLUSIVE",
  proposedPrice: 750.5,
};

describe("clearance request form", () => {
  it("accepts a complete request", () => {
    expect(clearanceRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("requires at least 10 characters of usage and project detail", () => {
    const result = clearanceRequestSchema.safeParse({ ...valid, intendedUsage: "short", projectDescription: "tiny" });
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "intendedUsage",
      "projectDescription",
    ]);
  });

  it("rejects a missing or negative price", () => {
    expect(clearanceRequestSchema.safeParse({ ...valid, proposedPrice: undefined }).success).toBe(false);
    expect(clearanceRequestSchema.safeParse({ ...valid, proposedPrice: -1 }).success).toBe(false);
  });

  it("builds exactly the body the API accepts, with the price in paise", () => {
    const parsed = clearanceRequestSchema.parse(valid);
    const body = toRequestBody(SAMPLE_ID, parsed, "INR");
    expect(body.proposedPriceMinor).toBe(75_050);
    // The backend schema is strict: any unexpected key (such as "proposedPrice") would be refused.
    expect(createLicensingRequestSchema.safeParse(body).success).toBe(true);
  });
});
