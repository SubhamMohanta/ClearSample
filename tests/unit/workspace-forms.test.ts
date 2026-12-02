import { describe, expect, it } from "vitest";
import { offerFormSchema, toOfferBody, toReason } from "@/components/features/licensing/negotiation-schemas";
import { buildTimeline } from "@/components/features/licensing/request-timeline";
import {
  producerProfileFormSchema,
  rightsHolderProfileFormSchema,
  toProducerProfileBody,
  toRightsHolderProfileBody,
} from "@/components/features/workspace/profile-schemas";
import { evidenceFormSchema, submissionBlocker } from "@/components/features/workspace/verification-schemas";
import { sampleFormSchema, toCreateSampleBody, toUpdateSampleBody } from "@/components/features/samples/sample-form-schema";
import type { LicensingRequest, Offer } from "@/hooks/use-licensing";
import { changeStatusSchema, createOfferSchema } from "@/modules/licensing/licensing.schemas";
import { updateProducerProfileSchema, updateRightsHolderProfileSchema } from "@/modules/profiles/profiles.schemas";
import { createSampleSchema, updateSampleSchema } from "@/modules/samples/samples.schemas";
import { submitVerificationSchema } from "@/modules/verification/verification.schemas";

const UUID = "4f2c1a9e-8b7d-4c3e-9f1a-2b3c4d5e6f70";

describe("offer form", () => {
  it("builds a body the API's strict offer schema accepts, in paise", () => {
    const values = offerFormSchema.parse({ amount: 640.5, terms: "Use in one track, credit as listed." });
    const body = { licensingRequestId: UUID, ...toOfferBody(values, "INR") };
    expect(body.amountMinor).toBe(64_050);
    expect(createOfferSchema.safeParse(body).success).toBe(true);
  });

  it("requires 10+ characters of terms and a price", () => {
    expect(offerFormSchema.safeParse({ amount: 100, terms: "short" }).success).toBe(false);
    expect(offerFormSchema.safeParse({ amount: undefined, terms: "long enough terms here" }).success).toBe(false);
  });

  it("sends a reason only when one was typed", () => {
    expect(toReason("   ")).toBeUndefined();
    expect(changeStatusSchema.safeParse({ status: "REJECTED", reason: toReason("  Not available  ") }).success).toBe(true);
  });
});

describe("sample form", () => {
  const valid = {
    title: "Night Bus Keys",
    description: "Late-night electric piano loop.",
    genreId: UUID,
    bpm: 92,
    musicalKey: "A minor",
    mood: "",
    rightsType: "MASTER" as const,
    price: 750,
    licensingConditions: "Non-exclusive, one released track.",
    status: "DRAFT" as const,
  };

  it("creates bodies the API's strict create schema accepts (no file references)", () => {
    const body = toCreateSampleBody(sampleFormSchema.parse(valid));
    expect(body).toMatchObject({ priceMinor: 75_000, currency: "INR", mood: null, status: "DRAFT" });
    expect(body).not.toHaveProperty("audioFileReference");
    expect(createSampleSchema.safeParse(body).success).toBe(true);
  });

  it("never sends ARCHIVED on create, but can on update", () => {
    const archived = sampleFormSchema.parse({ ...valid, status: "ARCHIVED" });
    expect(toCreateSampleBody(archived).status).toBe("DRAFT");
    const update = toUpdateSampleBody(archived, "INR");
    expect(update.status).toBe("ARCHIVED");
    expect(updateSampleSchema.safeParse(update).success).toBe(true);
  });

  it("clears an empty BPM and rejects out-of-range values", () => {
    expect(toCreateSampleBody(sampleFormSchema.parse({ ...valid, bpm: undefined })).bpm).toBeNull();
    expect(sampleFormSchema.safeParse({ ...valid, bpm: 400 }).success).toBe(false);
    expect(sampleFormSchema.safeParse({ ...valid, genreId: "" }).success).toBe(false);
  });
});

describe("profile forms", () => {
  it("sends an empty bio as null and passes the producer schema", () => {
    const body = toProducerProfileBody(
      producerProfileFormSchema.parse({ displayName: "Ada", biography: "  ", preferredGenreIds: [UUID] }),
    );
    expect(body.biography).toBeNull();
    expect(updateProducerProfileSchema.safeParse(body).success).toBe(true);
  });

  it("limits preferred genres to 10", () => {
    const ids = Array.from({ length: 11 }, () => UUID);
    expect(producerProfileFormSchema.safeParse({ displayName: "Ada", biography: "", preferredGenreIds: ids }).success).toBe(false);
  });

  it("passes the rights holder schema, which has no verification field", () => {
    const body = toRightsHolderProfileBody(rightsHolderProfileFormSchema.parse({ organizationName: "Tape Label", biography: "Est. 1999" }));
    expect(body).not.toHaveProperty("verificationStatus");
    expect(updateRightsHolderProfileSchema.safeParse(body).success).toBe(true);
  });
});

describe("verification", () => {
  it("matches the API's 20-character minimum", () => {
    expect(evidenceFormSchema.safeParse({ evidenceDescription: "too short" }).success).toBe(false);
    const ok = evidenceFormSchema.parse({ evidenceDescription: "ISRC GBXXX0000001, distributor account 42." });
    expect(submitVerificationSchema.safeParse(ok).success).toBe(true);
  });

  it("blocks a new submission while verified or while one is pending", () => {
    const pending = { id: "1", evidenceDescription: "x", evidenceFileReference: null, status: "PENDING" as const, reviewNotes: null, submittedAt: "", reviewedAt: null };
    expect(submissionBlocker({ verificationStatus: "VERIFIED", submissions: [] })).toMatch(/verified/);
    expect(submissionBlocker({ verificationStatus: "PENDING", submissions: [pending] })).toMatch(/waiting/);
    expect(submissionBlocker({ verificationStatus: "REJECTED", submissions: [{ ...pending, status: "REJECTED" }] })).toBeNull();
  });
});

describe("buildTimeline", () => {
  const base = {
    id: UUID,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-03T10:00:00.000Z",
    expiresAt: "2026-12-31T10:00:00.000Z",
    status: "OFFER_SENT",
    license: null,
  } as unknown as LicensingRequest;
  const offer = (role: "PRODUCER" | "RIGHTS_HOLDER", at: string) =>
    ({ id: at, createdAt: at, createdBy: { id: "u", name: "n", role } }) as unknown as Offer;

  it("orders known events and ends an open request with its expiry", () => {
    const events = buildTimeline(base, [offer("RIGHTS_HOLDER", "2026-12-02T10:00:00.000Z")]);
    expect(events.map((event) => event.label)).toEqual([
      "Request sent",
      "Offer from the rights holder",
      "Expires if nobody acts by then",
    ]);
  });

  it("uses the license date for an approved request", () => {
    const approved = { ...base, status: "APPROVED", license: { issuedAt: "2026-12-04T10:00:00.000Z" } } as unknown as LicensingRequest;
    expect(buildTimeline(approved, []).at(-1)?.label).toBe("Approved · license issued");
  });
});
