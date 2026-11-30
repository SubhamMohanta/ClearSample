import { describe, expect, it } from "vitest";
import { GET as getOffers } from "@/app/api/v1/licensing-requests/[id]/offers/route";
import { GET as getRequestRoute } from "@/app/api/v1/licensing-requests/[id]/route";
import { PATCH as patchStatus } from "@/app/api/v1/licensing-requests/[id]/status/route";
import { GET as listRequests, POST as postRequest } from "@/app/api/v1/licensing-requests/route";
import { POST as postOffer } from "@/app/api/v1/offers/route";
import { getPrisma } from "@/lib/prisma";
import { loginAs } from "../helpers/auth";
import { useCleanDatabase } from "../helpers/db";
import {
  createAdmin,
  createProducer,
  createRightsHolder,
  createSample,
  licensingRequestInput,
} from "../helpers/factories";
import { getRequest, idContext, jsonRequest, readBody } from "../helpers/http";

useCleanDatabase();

type TestUser = { id: string };

const OFFER_TERMS = "Non-exclusive licence for one single, credit required on release.";

/** A verified rights holder with a published sample, and a producer. */
async function setupMarketplace() {
  const rightsHolder = await createRightsHolder();
  const producer = await createProducer();
  const sample = await createSample(rightsHolder.profileId, { priceMinor: 50_000 });
  return { rightsHolder, producer, sample };
}

async function createRequestAs(producer: TestUser, sampleId: string, overrides = {}) {
  loginAs(producer);
  const response = await postRequest(
    jsonRequest("POST", "/api/v1/licensing-requests", licensingRequestInput(sampleId, overrides)),
    undefined,
  );
  return { response, body: await readBody(response) };
}

async function changeStatusAs(user: TestUser, requestId: string, status: string) {
  loginAs(user);
  const response = await patchStatus(jsonRequest("PATCH", "/x", { status }), idContext(requestId));
  return { response, body: await readBody(response) };
}

async function offerAs(user: TestUser, licensingRequestId: string, amountMinor: number) {
  loginAs(user);
  const response = await postOffer(
    jsonRequest("POST", "/api/v1/offers", { licensingRequestId, amountMinor, terms: OFFER_TERMS }),
    undefined,
  );
  return { response, body: await readBody(response) };
}

async function storedStatus(requestId: string) {
  const request = await getPrisma().licensingRequest.findUniqueOrThrow({
    where: { id: requestId },
  });
  return request.status;
}

describe("creating a licensing request", () => {
  it("lets a producer request a published sample", async () => {
    const { producer, sample } = await setupMarketplace();

    const { response, body } = await createRequestAs(producer, sample.id);

    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({
      status: "PENDING",
      proposedPriceMinor: 40_000,
      currency: "INR",
      license: null,
    });
    expect(body.data.producer.id).toBe(producer.profileId);
    expect(body.data.legalNotice).toContain("not, by itself, proof of ownership");
  });

  it("does not let a rights holder create a request", async () => {
    const { rightsHolder, sample } = await setupMarketplace();

    const { response } = await createRequestAs(rightsHolder, sample.id);

    expect(response.status).toBe(403);
    expect(await getPrisma().licensingRequest.count()).toBe(0);
  });

  it("answers 404 for a draft sample, without revealing that it exists", async () => {
    const rightsHolder = await createRightsHolder();
    const draft = await createSample(rightsHolder.profileId, { status: "DRAFT" });

    const { response } = await createRequestAs(await createProducer(), draft.id);

    expect(response.status).toBe(404);
  });

  it("rejects a second open request for the same sample", async () => {
    const { producer, sample } = await setupMarketplace();
    await createRequestAs(producer, sample.id);

    const { response } = await createRequestAs(producer, sample.id);

    expect(response.status).toBe(409);
    expect(await getPrisma().licensingRequest.count()).toBe(1);
  });

  it("allows a new request after the previous one was cancelled", async () => {
    const { producer, sample } = await setupMarketplace();
    const first = await createRequestAs(producer, sample.id);
    await changeStatusAs(producer, first.body.data.id, "CANCELLED");

    const { response } = await createRequestAs(producer, sample.id);

    expect(response.status).toBe(201);
  });

  it("ignores a status or producer supplied by the client", async () => {
    const { producer, sample } = await setupMarketplace();

    const { response } = await createRequestAs(producer, sample.id, { status: "APPROVED" });

    expect(response.status).toBe(400);
    expect(await getPrisma().licensingRequest.count()).toBe(0);
  });
});

describe("who can see a licensing request", () => {
  it("shows it to its producer, its rights holder and admins only", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;

    for (const user of [producer, rightsHolder, await createAdmin()]) {
      loginAs(user);
      expect((await getRequestRoute(getRequest("/x"), idContext(id))).status).toBe(200);
    }

    for (const outsider of [await createProducer(), await createRightsHolder()]) {
      loginAs(outsider);
      expect((await getRequestRoute(getRequest("/x"), idContext(id))).status).toBe(404);
      expect((await getOffers(getRequest("/x"), idContext(id))).status).toBe(404);
    }
  });

  it("lists only the caller's own requests", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    await createRequestAs(producer, sample.id);

    const otherRightsHolder = await createRightsHolder();
    const otherSample = await createSample(otherRightsHolder.profileId);
    const otherProducer = await createProducer();
    await createRequestAs(otherProducer, otherSample.id);

    const totals: Record<string, number> = {};
    for (const [name, user] of Object.entries({
      producer,
      rightsHolder,
      otherProducer,
      admin: await createAdmin(),
    })) {
      loginAs(user);
      const response = await listRequests(getRequest("/api/v1/licensing-requests"), undefined);
      totals[name] = (await readBody(response)).meta.total;
    }

    expect(totals).toEqual({ producer: 1, rightsHolder: 1, otherProducer: 1, admin: 2 });
  });
});

describe("the licensing state machine", () => {
  it("approves a request at the proposed price and issues a license", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body: created } = await createRequestAs(producer, sample.id);
    const id = created.data.id;

    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");
    const { response, body } = await changeStatusAs(rightsHolder, id, "APPROVED");

    expect(response.status).toBe(200);
    expect(body.data.status).toBe("APPROVED");
    expect(body.data.license).toMatchObject({
      agreedPriceMinor: 40_000,
      currency: "INR",
      licenseType: "NON_EXCLUSIVE",
      status: "ACTIVE",
      licenseTerms: sample.licensingConditions,
    });
  });

  it("never lets a producer approve their own request", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;

    expect((await changeStatusAs(producer, id, "APPROVED")).response.status).toBe(409);

    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");
    expect((await changeStatusAs(producer, id, "APPROVED")).response.status).toBe(403);

    expect(await storedStatus(id)).toBe("UNDER_REVIEW");
    expect(await getPrisma().license.count()).toBe(0);
  });

  it("never lets a producer accept their own counteroffer", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;
    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");
    await offerAs(rightsHolder, id, 60_000);
    await offerAs(producer, id, 45_000);

    const { response } = await changeStatusAs(producer, id, "APPROVED");

    expect(response.status).toBe(403);
    expect(await storedStatus(id)).toBe("COUNTER_OFFERED");
    expect(await getPrisma().license.count()).toBe(0);
  });

  it("runs a full negotiation and licenses at the accepted offer's price and terms", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;

    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");
    expect((await offerAs(rightsHolder, id, 60_000)).response.status).toBe(201);
    expect(await storedStatus(id)).toBe("OFFER_SENT");

    expect((await offerAs(producer, id, 45_000)).response.status).toBe(201);
    expect(await storedStatus(id)).toBe("COUNTER_OFFERED");

    expect((await offerAs(rightsHolder, id, 52_000)).response.status).toBe(201);
    expect(await storedStatus(id)).toBe("OFFER_SENT");

    // The producer accepts the rights holder's latest offer.
    const { response, body: approved } = await changeStatusAs(producer, id, "APPROVED");

    expect(response.status).toBe(200);
    expect(approved.data.license).toMatchObject({
      agreedPriceMinor: 52_000,
      licenseTerms: OFFER_TERMS,
    });

    loginAs(producer);
    const offers = (await readBody(await getOffers(getRequest("/x"), idContext(id)))).data;
    expect(offers.map((o: { amountMinor: number }) => o.amountMinor)).toEqual([
      60_000, 45_000, 52_000,
    ]);
    expect(offers.map((o: { status: string }) => o.status)).toEqual([
      "SUPERSEDED",
      "SUPERSEDED",
      "ACCEPTED",
    ]);
  });

  it("keeps the license terms even if the sample is edited afterwards", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");
    await changeStatusAs(rightsHolder, body.data.id, "APPROVED");

    await getPrisma().sample.update({
      where: { id: sample.id },
      data: { licensingConditions: "Completely different terms.", priceMinor: 1 },
    });

    const license = await getPrisma().license.findFirstOrThrow();
    expect(license.licenseTerms).toBe(sample.licensingConditions);
    expect(license.agreedPriceMinor).toBe(40_000);
  });

  it.each([
    ["approve a request that is still PENDING", ["APPROVED"], 409],
    ["review a request twice", ["UNDER_REVIEW", "UNDER_REVIEW"], 409],
    ["reopen a rejected request", ["REJECTED", "UNDER_REVIEW"], 409],
    ["approve a rejected request", ["REJECTED", "APPROVED"], 409],
  ])("refuses to %s", async (_label, steps, expectedStatus) => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);

    let last = 0;
    for (const step of steps) {
      last = (await changeStatusAs(rightsHolder, body.data.id, step)).response.status;
    }

    expect(last).toBe(expectedStatus);
  });

  it("does not accept OFFER_SENT, COUNTER_OFFERED or EXPIRED as a direct status change", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);

    for (const status of ["OFFER_SENT", "COUNTER_OFFERED", "EXPIRED", "PENDING"]) {
      const { response } = await changeStatusAs(rightsHolder, body.data.id, status);
      expect(response.status).toBe(400);
    }
    expect(await storedStatus(body.data.id)).toBe("PENDING");
  });

  it("lets only the producer cancel and only the rights holder reject", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;

    expect((await changeStatusAs(rightsHolder, id, "CANCELLED")).response.status).toBe(403);
    expect((await changeStatusAs(producer, id, "REJECTED")).response.status).toBe(403);
    expect((await changeStatusAs(producer, id, "CANCELLED")).response.status).toBe(200);
    expect(await storedStatus(id)).toBe("CANCELLED");
  });

  it("stops outsiders and admins from changing a request", async () => {
    const { producer, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;

    expect(
      (await changeStatusAs(await createRightsHolder(), id, "UNDER_REVIEW")).response.status,
    ).toBe(404);
    expect((await changeStatusAs(await createProducer(), id, "CANCELLED")).response.status).toBe(
      404,
    );
    expect((await changeStatusAs(await createAdmin(), id, "REJECTED")).response.status).toBe(403);
    expect(await storedStatus(id)).toBe("PENDING");
  });

  it("refuses approval when the rights holder is not verified", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");
    await getPrisma().rightsHolderProfile.update({
      where: { id: rightsHolder.profileId },
      data: { verificationStatus: "REJECTED" },
    });

    const { response } = await changeStatusAs(rightsHolder, body.data.id, "APPROVED");

    expect(response.status).toBe(403);
    expect(await getPrisma().license.count()).toBe(0);
  });

  it("issues exactly one license when two approvals arrive at the same time", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;
    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");

    loginAs(rightsHolder);
    const responses = await Promise.all([
      patchStatus(jsonRequest("PATCH", "/x", { status: "APPROVED" }), idContext(id)),
      patchStatus(jsonRequest("PATCH", "/x", { status: "APPROVED" }), idContext(id)),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await getPrisma().license.count()).toBe(1);
  });
});

describe("offers", () => {
  it("does not let a rights holder make an offer before starting the review", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);

    const { response } = await offerAs(rightsHolder, body.data.id, 60_000);

    expect(response.status).toBe(409);
    expect(await getPrisma().offer.count()).toBe(0);
  });

  it("does not let a producer counter before there is an offer", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");

    const { response } = await offerAs(producer, body.data.id, 30_000);

    // There is no UNDER_REVIEW -> COUNTER_OFFERED move at all, hence 409.
    expect(response.status).toBe(409);
    expect(await getPrisma().offer.count()).toBe(0);
  });

  it("does not let either side make two offers in a row", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");
    await offerAs(rightsHolder, body.data.id, 60_000);

    const { response } = await offerAs(rightsHolder, body.data.id, 55_000);

    expect(response.status).toBe(409);
    expect(await getPrisma().offer.count()).toBe(1);
  });

  it("stops people outside the request from making offers", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");

    const { response } = await offerAs(await createRightsHolder(), body.data.id, 1);

    expect(response.status).toBe(404);
    expect(await getPrisma().offer.count()).toBe(0);
  });

  it("closes the open offer when the request is rejected", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");
    await offerAs(rightsHolder, body.data.id, 60_000);
    await offerAs(producer, body.data.id, 10);

    await changeStatusAs(rightsHolder, body.data.id, "REJECTED");

    const openOffers = await getPrisma().offer.count({ where: { status: "PENDING" } });
    expect(openOffers).toBe(0);
    expect((await offerAs(rightsHolder, body.data.id, 60_000)).response.status).toBe(409);
  });

  it("rejects invalid amounts", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    await changeStatusAs(rightsHolder, body.data.id, "UNDER_REVIEW");

    expect((await offerAs(rightsHolder, body.data.id, -5)).response.status).toBe(400);
    expect((await offerAs(rightsHolder, body.data.id, 12.5)).response.status).toBe(400);
  });
});

describe("expiry and audit trail", () => {
  it("expires an unanswered request instead of treating silence as consent", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;
    await getPrisma().licensingRequest.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const { response } = await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");

    expect(response.status).toBe(409);
    expect(await storedStatus(id)).toBe("EXPIRED");
    expect(await getPrisma().license.count()).toBe(0);
  });

  it("records every step with who did it", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;
    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");
    await offerAs(rightsHolder, id, 60_000);
    await changeStatusAs(producer, id, "APPROVED");

    const logs = await getPrisma().auditLog.findMany({
      where: { action: { not: "USER_REGISTERED" } },
      orderBy: { createdAt: "asc" },
    });

    expect(logs.map((log) => [log.action, log.actorId])).toEqual([
      ["LICENSING_REQUEST_CREATED", producer.id],
      ["LICENSING_REQUEST_STATUS_CHANGED", rightsHolder.id],
      ["OFFER_CREATED", rightsHolder.id],
      ["LICENSE_ISSUED", producer.id],
      ["LICENSING_REQUEST_STATUS_CHANGED", producer.id],
    ]);
  });

  it("saves nothing when a step in the middle of an approval fails", async () => {
    const { producer, rightsHolder, sample } = await setupMarketplace();
    const { body } = await createRequestAs(producer, sample.id);
    const id = body.data.id;
    await changeStatusAs(rightsHolder, id, "UNDER_REVIEW");
    await offerAs(rightsHolder, id, 60_000);
    // Remove the open offer behind the application's back, so that the
    // approval fails after the status has already been updated.
    await getPrisma().offer.deleteMany();

    const { response } = await changeStatusAs(producer, id, "APPROVED");

    expect(response.status).toBe(409);
    // The transaction rolled back: the status change was undone too.
    expect(await storedStatus(id)).toBe("OFFER_SENT");
    expect(await getPrisma().license.count()).toBe(0);
  });
});
