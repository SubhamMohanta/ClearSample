import { describe, expect, it } from "vitest";
import { GET as listAuditLogs } from "@/app/api/v1/admin/audit-logs/route";
import { PATCH as patchUserStatus } from "@/app/api/v1/admin/users/[id]/status/route";
import { GET as listUsers } from "@/app/api/v1/admin/users/route";
import { PATCH as reviewRoute } from "@/app/api/v1/admin/verifications/[id]/route";
import { GET as listVerifications } from "@/app/api/v1/admin/verifications/route";
import { GET as getMe } from "@/app/api/v1/users/me/route";
import { GET as getMyVerification } from "@/app/api/v1/verification/me/route";
import { POST as submitRoute } from "@/app/api/v1/verification/route";
import { getPrisma } from "@/lib/prisma";
import { loginAs } from "../helpers/auth";
import { useCleanDatabase } from "../helpers/db";
import { createAdmin, createProducer, createRightsHolder } from "../helpers/factories";
import { getRequest, idContext, jsonRequest, readBody } from "../helpers/http";

useCleanDatabase();

const EVIDENCE = "We own the master recordings; registration numbers and contracts on request.";

async function submitAs(user: { id: string }, body: unknown = { evidenceDescription: EVIDENCE }) {
  loginAs(user);
  const response = await submitRoute(jsonRequest("POST", "/api/v1/verification", body), undefined);
  return { response, body: await readBody(response) };
}

async function reviewAs(user: { id: string }, verificationId: string, body: unknown) {
  loginAs(user);
  const response = await reviewRoute(jsonRequest("PATCH", "/x", body), idContext(verificationId));
  return { response, body: await readBody(response) };
}

async function profileStatus(profileId: string) {
  const profile = await getPrisma().rightsHolderProfile.findUniqueOrThrow({
    where: { id: profileId },
  });
  return profile.verificationStatus;
}

describe("submitting a verification request", () => {
  it("creates a pending submission and marks the profile as PENDING", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });

    const { response, body } = await submitAs(rightsHolder);

    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({ status: "PENDING", evidenceDescription: EVIDENCE });
    expect(await profileStatus(rightsHolder.profileId)).toBe("PENDING");
  });

  it("never verifies anyone automatically", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });

    await submitAs(rightsHolder);

    expect(await profileStatus(rightsHolder.profileId)).not.toBe("VERIFIED");
  });

  it("does not let a producer submit", async () => {
    const { response } = await submitAs(await createProducer());

    expect(response.status).toBe(403);
    expect(await getPrisma().rightsVerification.count()).toBe(0);
  });

  it("rejects a second submission while one is waiting", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    await submitAs(rightsHolder);

    const { response } = await submitAs(rightsHolder);

    expect(response.status).toBe(409);
    expect(await getPrisma().rightsVerification.count()).toBe(1);
  });

  it("rejects a submission from an already verified rights holder", async () => {
    const { response } = await submitAs(await createRightsHolder());

    expect(response.status).toBe(409);
  });

  it("rejects evidence that is too short, and a client-chosen status", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });

    expect((await submitAs(rightsHolder, { evidenceDescription: "trust me" })).response.status).toBe(
      400,
    );
    expect(
      (await submitAs(rightsHolder, { evidenceDescription: EVIDENCE, status: "APPROVED" })).response
        .status,
    ).toBe(400);
  });

  it("shows a rights holder their own status and history", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    await submitAs(rightsHolder);

    const response = await getMyVerification(getRequest("/api/v1/verification/me"), undefined);
    const body = await readBody(response);

    expect(body.data.verificationStatus).toBe("PENDING");
    expect(body.data.submissions).toHaveLength(1);
  });
});

describe("admin review of verification requests", () => {
  it("lets an admin approve, which verifies the rights holder", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const admin = await createAdmin();
    const { body: submitted } = await submitAs(rightsHolder);

    const { response, body } = await reviewAs(admin, submitted.data.id, { decision: "APPROVED" });

    expect(response.status).toBe(200);
    expect(body.data.status).toBe("APPROVED");
    expect(body.data.reviewedBy.id).toBe(admin.id);
    expect(await profileStatus(rightsHolder.profileId)).toBe("VERIFIED");
  });

  it("lets an admin reject with notes, after which the rights holder can resubmit", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const admin = await createAdmin();
    const { body: submitted } = await submitAs(rightsHolder);

    const { response } = await reviewAs(admin, submitted.data.id, {
      decision: "REJECTED",
      reviewNotes: "The evidence does not identify the recordings.",
    });

    expect(response.status).toBe(200);
    expect(await profileStatus(rightsHolder.profileId)).toBe("REJECTED");
    expect((await submitAs(rightsHolder)).response.status).toBe(201);
    expect(await getPrisma().rightsVerification.count()).toBe(2);
  });

  it("requires notes for a rejection", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const { body: submitted } = await submitAs(rightsHolder);

    const { response } = await reviewAs(await createAdmin(), submitted.data.id, {
      decision: "REJECTED",
    });

    expect(response.status).toBe(400);
    expect(await profileStatus(rightsHolder.profileId)).toBe("PENDING");
  });

  it("does not let a rights holder approve their own verification", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const { body: submitted } = await submitAs(rightsHolder);

    for (const user of [rightsHolder, await createProducer()]) {
      const { response } = await reviewAs(user, submitted.data.id, { decision: "APPROVED" });
      expect(response.status).toBe(403);
    }
    expect(await profileStatus(rightsHolder.profileId)).toBe("PENDING");
  });

  it("refuses to review the same submission twice", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const admin = await createAdmin();
    const { body: submitted } = await submitAs(rightsHolder);
    await reviewAs(admin, submitted.data.id, { decision: "APPROVED" });

    const { response } = await reviewAs(admin, submitted.data.id, {
      decision: "REJECTED",
      reviewNotes: "Changed my mind.",
    });

    expect(response.status).toBe(409);
    expect(await profileStatus(rightsHolder.profileId)).toBe("VERIFIED");
  });

  it("answers 404 for an unknown submission", async () => {
    const { response } = await reviewAs(await createAdmin(), crypto.randomUUID(), {
      decision: "APPROVED",
    });

    expect(response.status).toBe(404);
  });

  it("lists the review queue for admins only, filtered by status", async () => {
    const first = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const second = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const admin = await createAdmin();
    const { body: submitted } = await submitAs(first);
    await submitAs(second);
    await reviewAs(admin, submitted.data.id, { decision: "APPROVED" });

    loginAs(admin);
    const pending = await readBody(
      await listVerifications(getRequest("/api/v1/admin/verifications?status=PENDING"), undefined),
    );
    expect(pending.meta.total).toBe(1);
    expect(pending.data[0].rightsHolder.id).toBe(second.profileId);

    loginAs(first);
    const forbidden = await listVerifications(
      getRequest("/api/v1/admin/verifications"),
      undefined,
    );
    expect(forbidden.status).toBe(403);
  });
});

describe("admin user management", () => {
  it("filters users by role and search text", async () => {
    await createProducer({ email: "findme@example.test" });
    await createRightsHolder();
    loginAs(await createAdmin());

    const byRole = await readBody(
      await listUsers(getRequest("/api/v1/admin/users?role=RIGHTS_HOLDER"), undefined),
    );
    const bySearch = await readBody(
      await listUsers(getRequest("/api/v1/admin/users?q=FINDME"), undefined),
    );

    expect(byRole.meta.total).toBe(1);
    expect(bySearch.data.map((u: { email: string }) => u.email)).toEqual(["findme@example.test"]);
  });

  it("suspends a user, who is then locked out, and can reactivate them", async () => {
    const producer = await createProducer();
    const admin = await createAdmin();

    loginAs(admin);
    const suspend = await patchUserStatus(
      jsonRequest("PATCH", "/x", { accountStatus: "SUSPENDED", reason: "Fraud report." }),
      idContext(producer.id),
    );
    expect(suspend.status).toBe(200);

    loginAs(producer);
    expect((await getMe(getRequest("/api/v1/users/me"), undefined)).status).toBe(403);

    loginAs(admin);
    await patchUserStatus(
      jsonRequest("PATCH", "/x", { accountStatus: "ACTIVE" }),
      idContext(producer.id),
    );

    loginAs(producer);
    expect((await getMe(getRequest("/api/v1/users/me"), undefined)).status).toBe(200);
  });

  it("does not let an admin suspend themselves", async () => {
    const admin = await createAdmin();
    loginAs(admin);

    const response = await patchUserStatus(
      jsonRequest("PATCH", "/x", { accountStatus: "SUSPENDED" }),
      idContext(admin.id),
    );

    expect(response.status).toBe(409);
  });

  it("does not let non-admins suspend anyone", async () => {
    const victim = await createProducer();
    loginAs(await createRightsHolder());

    const response = await patchUserStatus(
      jsonRequest("PATCH", "/x", { accountStatus: "SUSPENDED" }),
      idContext(victim.id),
    );

    expect(response.status).toBe(403);
    const stored = await getPrisma().user.findUniqueOrThrow({ where: { id: victim.id } });
    expect(stored.accountStatus).toBe("ACTIVE");
  });

  it("cannot be used to change a role", async () => {
    const producer = await createProducer();
    loginAs(await createAdmin());

    const response = await patchUserStatus(
      jsonRequest("PATCH", "/x", { accountStatus: "ACTIVE", role: "ADMIN" }),
      idContext(producer.id),
    );

    expect(response.status).toBe(400);
  });
});

describe("audit log", () => {
  it("shows admins what happened, newest first, and can be filtered", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const admin = await createAdmin();
    const { body: submitted } = await submitAs(rightsHolder);
    await reviewAs(admin, submitted.data.id, { decision: "APPROVED" });

    loginAs(admin);
    const all = await readBody(
      await listAuditLogs(getRequest("/api/v1/admin/audit-logs"), undefined),
    );
    const filtered = await readBody(
      await listAuditLogs(
        getRequest(`/api/v1/admin/audit-logs?actorId=${rightsHolder.id}`),
        undefined,
      ),
    );

    expect(all.data.map((log: { action: string }) => log.action)).toEqual([
      "VERIFICATION_REVIEWED",
      "VERIFICATION_SUBMITTED",
    ]);
    expect(all.data[0].actor).toMatchObject({ id: admin.id, role: "ADMIN" });
    expect(filtered.meta.total).toBe(1);
  });

  it("is not available to other roles", async () => {
    loginAs(await createProducer());

    const response = await listAuditLogs(getRequest("/api/v1/admin/audit-logs"), undefined);

    expect(response.status).toBe(403);
  });
});
