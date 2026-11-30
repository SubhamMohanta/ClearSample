import { describe, expect, it } from "vitest";
import { PATCH as patchDispute } from "@/app/api/v1/admin/disputes/[id]/route";
import { GET as listDisputesRoute, POST as postDispute } from "@/app/api/v1/disputes/route";
import { GET as getDocument } from "@/app/api/v1/licensing-requests/[id]/license-document/route";
import { PATCH as patchStatus } from "@/app/api/v1/licensing-requests/[id]/status/route";
import { POST as postRequest } from "@/app/api/v1/licensing-requests/route";
import { POST as postOffer } from "@/app/api/v1/offers/route";
import { getPrisma } from "@/lib/prisma";
import { formatMoney } from "@/modules/licensing/licensing.service";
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

const REASON = "The other party does not appear to control the master recording they listed.";
const OFFER_TERMS = "Non-exclusive licence for one single, credit required on release.";

/** A request between a producer and a verified rights holder, optionally approved. */
async function setupRequest(options: { approved?: boolean } = {}) {
  const rightsHolder = await createRightsHolder();
  const producer = await createProducer();
  const sample = await createSample(rightsHolder.profileId, { title: "Tape Loop" });

  loginAs(producer);
  const created = await readBody(
    await postRequest(
      jsonRequest("POST", "/api/v1/licensing-requests", licensingRequestInput(sample.id)),
      undefined,
    ),
  );
  const requestId: string = created.data.id;

  if (options.approved) {
    loginAs(rightsHolder);
    await patchStatus(jsonRequest("PATCH", "/x", { status: "UNDER_REVIEW" }), idContext(requestId));
    await postOffer(
      jsonRequest("POST", "/api/v1/offers", {
        licensingRequestId: requestId,
        amountMinor: 36_050,
        terms: OFFER_TERMS,
      }),
      undefined,
    );
    loginAs(producer);
    await patchStatus(jsonRequest("PATCH", "/x", { status: "APPROVED" }), idContext(requestId));
  }

  return { rightsHolder, producer, sample, requestId };
}

async function raiseAs(user: TestUser, licensingRequestId: string, reason = REASON) {
  loginAs(user);
  const response = await postDispute(
    jsonRequest("POST", "/api/v1/disputes", { licensingRequestId, reason }),
    undefined,
  );
  return { response, body: await readBody(response) };
}

async function updateAs(user: TestUser, disputeId: string, body: unknown) {
  loginAs(user);
  const response = await patchDispute(jsonRequest("PATCH", "/x", body), idContext(disputeId));
  return { response, body: await readBody(response) };
}

async function listAs(user: TestUser, query = "") {
  loginAs(user);
  return readBody(await listDisputesRoute(getRequest(`/api/v1/disputes${query}`), undefined));
}

describe("raising a dispute", () => {
  it("lets either participant raise a dispute about their request", async () => {
    const { producer, rightsHolder, requestId } = await setupRequest();

    const first = await raiseAs(producer, requestId);
    const second = await raiseAs(rightsHolder, requestId);

    expect(first.response.status).toBe(201);
    expect(first.body.data).toMatchObject({ status: "OPEN", reason: REASON });
    expect(first.body.data.raisedBy.id).toBe(producer.id);
    expect(second.response.status).toBe(201);
  });

  it("hides the request from outsiders and keeps admins out of raising", async () => {
    const { requestId } = await setupRequest();

    expect((await raiseAs(await createProducer(), requestId)).response.status).toBe(404);
    expect((await raiseAs(await createRightsHolder(), requestId)).response.status).toBe(404);
    expect((await raiseAs(await createAdmin(), requestId)).response.status).toBe(403);
    expect(await getPrisma().dispute.count()).toBe(0);
  });

  it("rejects a second open dispute from the same person", async () => {
    const { producer, requestId } = await setupRequest();
    await raiseAs(producer, requestId);

    const { response } = await raiseAs(producer, requestId);

    expect(response.status).toBe(409);
    expect(await getPrisma().dispute.count()).toBe(1);
  });

  it("rejects a reason that is too short, and a client-chosen status", async () => {
    const { producer, requestId } = await setupRequest();

    expect((await raiseAs(producer, requestId, "bad")).response.status).toBe(400);

    loginAs(producer);
    const response = await postDispute(
      jsonRequest("POST", "/api/v1/disputes", {
        licensingRequestId: requestId,
        reason: REASON,
        status: "RESOLVED",
      }),
      undefined,
    );
    expect(response.status).toBe(400);
  });
});

describe("seeing disputes", () => {
  it("shows a dispute to both participants and admins, but not to outsiders", async () => {
    const { producer, rightsHolder, requestId } = await setupRequest();
    await raiseAs(producer, requestId);

    expect((await listAs(producer)).meta.total).toBe(1);
    expect((await listAs(rightsHolder)).meta.total).toBe(1);
    expect((await listAs(await createAdmin())).meta.total).toBe(1);
    expect((await listAs(await createProducer())).meta.total).toBe(0);
    expect((await listAs(await createRightsHolder())).meta.total).toBe(0);
  });

  it("filters by status", async () => {
    const { producer, requestId } = await setupRequest();
    await raiseAs(producer, requestId);
    const admin = await createAdmin();

    expect((await listAs(admin, "?status=OPEN")).meta.total).toBe(1);
    expect((await listAs(admin, "?status=RESOLVED")).meta.total).toBe(0);
  });
});

describe("admin review of disputes", () => {
  it("moves a dispute through review to resolved, recording the admin", async () => {
    const { producer, requestId } = await setupRequest();
    const admin = await createAdmin();
    const { body: raised } = await raiseAs(producer, requestId);

    const review = await updateAs(admin, raised.data.id, { status: "UNDER_REVIEW" });
    const resolved = await updateAs(admin, raised.data.id, {
      status: "RESOLVED",
      resolutionNotes: "Evidence reviewed; the listing was corrected.",
    });

    expect(review.body.data.status).toBe("UNDER_REVIEW");
    expect(review.body.data.resolvedBy).toBeNull();
    expect(resolved.response.status).toBe(200);
    expect(resolved.body.data).toMatchObject({
      status: "RESOLVED",
      resolutionNotes: "Evidence reviewed; the listing was corrected.",
    });
    expect(resolved.body.data.resolvedBy.id).toBe(admin.id);
    expect(resolved.body.data.resolvedAt).not.toBeNull();
  });

  it("requires notes to close a dispute", async () => {
    const { producer, requestId } = await setupRequest();
    const { body: raised } = await raiseAs(producer, requestId);

    const { response } = await updateAs(await createAdmin(), raised.data.id, {
      status: "DISMISSED",
    });

    expect(response.status).toBe(400);
  });

  it("does not let participants decide their own dispute", async () => {
    const { producer, rightsHolder, requestId } = await setupRequest();
    const { body: raised } = await raiseAs(producer, requestId);

    for (const user of [producer, rightsHolder]) {
      const { response } = await updateAs(user, raised.data.id, {
        status: "RESOLVED",
        resolutionNotes: "I win.",
      });
      expect(response.status).toBe(403);
    }
    const stored = await getPrisma().dispute.findUniqueOrThrow({ where: { id: raised.data.id } });
    expect(stored.status).toBe("OPEN");
  });

  it("cannot reopen or change a closed dispute", async () => {
    const { producer, requestId } = await setupRequest();
    const admin = await createAdmin();
    const { body: raised } = await raiseAs(producer, requestId);
    await updateAs(admin, raised.data.id, { status: "DISMISSED", resolutionNotes: "No basis." });

    const { response } = await updateAs(admin, raised.data.id, { status: "UNDER_REVIEW" });

    expect(response.status).toBe(409);
  });

  it("lets the same person raise a new dispute after the first was closed", async () => {
    const { producer, requestId } = await setupRequest();
    const { body: raised } = await raiseAs(producer, requestId);
    await updateAs(await createAdmin(), raised.data.id, {
      status: "DISMISSED",
      resolutionNotes: "No basis.",
    });

    expect((await raiseAs(producer, requestId)).response.status).toBe(201);
  });

  it("can revoke the license when resolving, and logs who did it", async () => {
    const { producer, requestId } = await setupRequest({ approved: true });
    const admin = await createAdmin();
    const { body: raised } = await raiseAs(producer, requestId);

    const { response, body } = await updateAs(admin, raised.data.id, {
      status: "RESOLVED",
      resolutionNotes: "The rights holder could not show ownership.",
      revokeLicense: true,
    });

    expect(response.status).toBe(200);
    expect(body.data.licensingRequest.license.status).toBe("REVOKED");
    const log = await getPrisma().auditLog.findFirstOrThrow({
      where: { action: "LICENSE_REVOKED" },
    });
    expect(log.actorId).toBe(admin.id);
  });

  it("never revokes a license unless explicitly asked", async () => {
    const { producer, requestId } = await setupRequest({ approved: true });
    const { body: raised } = await raiseAs(producer, requestId);

    await updateAs(await createAdmin(), raised.data.id, {
      status: "RESOLVED",
      resolutionNotes: "Resolved between the parties.",
    });

    const license = await getPrisma().license.findFirstOrThrow();
    expect(license.status).toBe("ACTIVE");
  });

  it("refuses to revoke when dismissing, or when there is no license", async () => {
    const withLicense = await setupRequest({ approved: true });
    const admin = await createAdmin();
    const first = await raiseAs(withLicense.producer, withLicense.requestId);

    const dismissing = await updateAs(admin, first.body.data.id, {
      status: "DISMISSED",
      resolutionNotes: "No basis.",
      revokeLicense: true,
    });
    expect(dismissing.response.status).toBe(400);

    const withoutLicense = await setupRequest();
    const second = await raiseAs(withoutLicense.producer, withoutLicense.requestId);

    const noLicense = await updateAs(admin, second.body.data.id, {
      status: "RESOLVED",
      resolutionNotes: "Nothing to revoke.",
      revokeLicense: true,
    });
    expect(noLicense.response.status).toBe(409);
    // The failed attempt rolled back: the dispute is still open.
    const stored = await getPrisma().dispute.findUniqueOrThrow({
      where: { id: second.body.data.id },
    });
    expect(stored.status).toBe("OPEN");
  });
});

describe("license document", () => {
  async function download(user: TestUser, requestId: string) {
    loginAs(user);
    return getDocument(getRequest("/x"), idContext(requestId));
  }

  it("gives both participants a text document with the agreed terms", async () => {
    const { producer, rightsHolder, requestId } = await setupRequest({ approved: true });

    for (const user of [producer, rightsHolder]) {
      const response = await download(user, requestId);
      const text = await response.text();

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(response.headers.get("content-disposition")).toMatch(
        /^attachment; filename="clearsample-license-[0-9a-f-]+\.txt"$/,
      );
      expect(text).toContain("Tape Loop");
      expect(text).toContain("Agreed price: INR 360.50");
      expect(text).toContain(OFFER_TERMS);
      expect(text).toContain("Status:               ACTIVE");
      expect(text).toContain("not, by itself, proof of ownership");
    }
  });

  it("answers 404 before the request is approved", async () => {
    const { producer, requestId } = await setupRequest();

    const response = await download(producer, requestId);

    expect(response.status).toBe(404);
    expect((await readBody(response)).error.code).toBe("NOT_FOUND");
  });

  it("is not available to people outside the request", async () => {
    const { requestId } = await setupRequest({ approved: true });

    expect((await download(await createProducer(), requestId)).status).toBe(404);
    expect((await download(await createRightsHolder(), requestId)).status).toBe(404);
  });

  it("shows a revoked license as revoked", async () => {
    const { producer, requestId } = await setupRequest({ approved: true });
    const { body: raised } = await raiseAs(producer, requestId);
    await updateAs(await createAdmin(), raised.data.id, {
      status: "RESOLVED",
      resolutionNotes: "Ownership not shown.",
      revokeLicense: true,
    });

    const text = await (await download(producer, requestId)).text();

    expect(text).toContain("Status:               REVOKED");
  });

  it("formats money without floating-point errors", () => {
    expect(formatMoney(36_050, "INR")).toBe("INR 360.50");
    expect(formatMoney(5, "INR")).toBe("INR 0.05");
    expect(formatMoney(0, "INR")).toBe("INR 0.00");
    expect(formatMoney(100_000_001, "INR")).toBe("INR 1000000.01");
  });
});
