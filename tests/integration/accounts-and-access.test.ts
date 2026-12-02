import { describe, expect, it } from "vitest";
import { GET as listAdminUsers } from "@/app/api/v1/admin/users/route";
import { GET as listRequests } from "@/app/api/v1/licensing-requests/route";
import { GET as getProfile, PATCH as patchProfile } from "@/app/api/v1/profiles/me/route";
import { POST as createSampleRoute } from "@/app/api/v1/samples/route";
import { GET as getMe, PATCH as patchMe } from "@/app/api/v1/users/me/route";
import { GET as getMyVerification } from "@/app/api/v1/verification/me/route";
import { getPrisma } from "@/lib/prisma";
import { loginAs, loginAsUnknownUser } from "../helpers/auth";
import { useCleanDatabase } from "../helpers/db";
import {
  createAdmin,
  createGenre,
  createProducer,
  createRightsHolder,
  sampleInput,
} from "../helpers/factories";
import { getRequest, jsonRequest, readBody } from "../helpers/http";

useCleanDatabase();

describe("authentication is required", () => {
  it.each([
    ["GET /users/me", () => getMe(getRequest("/api/v1/users/me"), undefined)],
    ["GET /profiles/me", () => getProfile(getRequest("/api/v1/profiles/me"), undefined)],
    [
      "GET /licensing-requests",
      () => listRequests(getRequest("/api/v1/licensing-requests"), undefined),
    ],
    ["GET /admin/users", () => listAdminUsers(getRequest("/api/v1/admin/users"), undefined)],
    [
      "POST /samples",
      () => createSampleRoute(jsonRequest("POST", "/api/v1/samples", {}), undefined),
    ],
  ])("%s answers 401 when logged out", async (_label, call) => {
    const response = await call();

    expect(response.status).toBe(401);
    expect((await readBody(response)).error.code).toBe("UNAUTHORIZED");
  });

  it("treats a session for a deleted user as logged out", async () => {
    loginAsUnknownUser();

    const response = await getMe(getRequest("/api/v1/users/me"), undefined);

    expect(response.status).toBe(401);
  });
});

describe("role-based access control", () => {
  it("stops a producer from using rights-holder endpoints", async () => {
    const genre = await createGenre();
    loginAs(await createProducer());

    const createResponse = await createSampleRoute(
      jsonRequest("POST", "/api/v1/samples", sampleInput(genre.id)),
      undefined,
    );
    const verificationResponse = await getMyVerification(
      getRequest("/api/v1/verification/me"),
      undefined,
    );

    expect(createResponse.status).toBe(403);
    expect(verificationResponse.status).toBe(403);
    expect(await getPrisma().sample.count()).toBe(0);
  });

  it("stops producers and rights holders from using admin endpoints", async () => {
    for (const user of [await createProducer(), await createRightsHolder()]) {
      loginAs(user);

      const response = await listAdminUsers(getRequest("/api/v1/admin/users"), undefined);

      expect(response.status).toBe(403);
      expect((await readBody(response)).error.code).toBe("FORBIDDEN");
    }
  });

  it("lets an admin list users, without password hashes", async () => {
    await createProducer();
    loginAs(await createAdmin());

    const response = await listAdminUsers(getRequest("/api/v1/admin/users"), undefined);
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(JSON.parse(text).meta.total).toBe(2);
    expect(text).not.toContain("passwordHash");
  });

  it("uses the role stored in the database, not anything the client sends", async () => {
    const producer = await createProducer();
    loginAs(producer);

    // A header or query parameter claiming to be an admin changes nothing.
    const request = new Request("http://localhost/api/v1/admin/users?role=ADMIN", {
      headers: { "x-role": "ADMIN" },
    });

    expect((await listAdminUsers(request, undefined)).status).toBe(403);
  });

  it("locks out a suspended user on their next request", async () => {
    const producer = await createProducer();
    loginAs(producer);
    expect((await getMe(getRequest("/api/v1/users/me"), undefined)).status).toBe(200);

    await getPrisma().user.update({
      where: { id: producer.id },
      data: { accountStatus: "SUSPENDED" },
    });

    const response = await getMe(getRequest("/api/v1/users/me"), undefined);
    expect(response.status).toBe(403);
  });
});

describe("/api/v1/users/me", () => {
  it("returns the caller's own account", async () => {
    const producer = await createProducer();
    loginAs(producer);

    const body = await readBody(await getMe(getRequest("/api/v1/users/me"), undefined));

    expect(body.data).toMatchObject({ id: producer.id, email: producer.email });
    expect(body.data).not.toHaveProperty("passwordHash");
  });

  it("lets a user change their name", async () => {
    loginAs(await createProducer());

    const response = await patchMe(
      jsonRequest("PATCH", "/api/v1/users/me", { name: "New Name" }),
      undefined,
    );

    expect(response.status).toBe(200);
    expect((await readBody(response)).data.name).toBe("New Name");
  });

  it.each([
    ["role", { name: "X Y", role: "ADMIN" }],
    ["accountStatus", { name: "X Y", accountStatus: "ACTIVE" }],
    ["email", { name: "X Y", email: "other@example.test" }],
  ])("refuses to change %s through the profile update", async (_field, body) => {
    const producer = await createProducer();
    loginAs(producer);

    const response = await patchMe(jsonRequest("PATCH", "/api/v1/users/me", body), undefined);

    expect(response.status).toBe(400);
    const stored = await getPrisma().user.findUniqueOrThrow({ where: { id: producer.id } });
    expect(stored.role).toBe("PRODUCER");
    expect(stored.email).toBe(producer.email);
  });
});

describe("/api/v1/profiles/me", () => {
  it("returns a producer profile for a producer", async () => {
    loginAs(await createProducer());

    const body = await readBody(await getProfile(getRequest("/api/v1/profiles/me"), undefined));

    expect(body.data.type).toBe("PRODUCER");
    expect(body.data.profile.preferredGenres).toEqual([]);
  });

  it("lets a producer set preferred genres", async () => {
    const house = await createGenre("House");
    loginAs(await createProducer());

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", {
        biography: "Lo-fi beats.",
        preferredGenreIds: [house.id],
      }),
      undefined,
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(body.data.profile.biography).toBe("Lo-fi beats.");
    expect(body.data.profile.preferredGenres).toEqual([
      { id: house.id, name: "House", slug: "house" },
    ]);
  });

  it("rejects genres that do not exist", async () => {
    loginAs(await createProducer());

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { preferredGenreIds: [crypto.randomUUID()] }),
      undefined,
    );

    expect(response.status).toBe(400);
  });

  it("saves emoji and non-Latin text in a bio", async () => {
    // Regression: on a database created as WIN1252 (the old Windows default
    // for the local dev database) this failed with PostgreSQL 22P05 and a 500.
    loginAs(await createRightsHolder());
    const biography = "Indie label 🙂 इंडी लेबल";

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { biography }),
      undefined,
    );

    expect(response.status).toBe(200);
    expect((await readBody(response)).data.profile.biography).toBe(biography);
  });

  it("answers 400, not 500, for text PostgreSQL can never store", async () => {
    loginAs(await createProducer());

    // A NUL character is rejected by PostgreSQL in every encoding.
    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { biography: "bad\u0000text" }),
      undefined,
    );

    expect(response.status).toBe(400);
    expect((await readBody(response)).error.code).toBe("VALIDATION_ERROR");
  });

  it("creates a missing producer profile on update instead of failing", async () => {
    const producer = await createProducer();
    await getPrisma().producerProfile.delete({ where: { id: producer.profileId } });
    loginAs(producer);

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { biography: "Back again." }),
      undefined,
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(body.data.type).toBe("PRODUCER");
    // No display name was sent, so the account name is used.
    expect(body.data.profile.displayName).toBe(producer.name);
    expect(body.data.profile.biography).toBe("Back again.");
  });

  it("creates a missing rights holder profile on update, unverified", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "VERIFIED" });
    await getPrisma().rightsHolderProfile.delete({ where: { id: rightsHolder.profileId } });
    loginAs(rightsHolder);

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { organizationName: "Tape Label" }),
      undefined,
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(body.data.profile.organizationName).toBe("Tape Label");
    // A recreated profile never inherits a verified status.
    expect(body.data.profile.verificationStatus).toBe("UNVERIFIED");
  });

  it("returns a profile on GET even when the row was missing", async () => {
    const producer = await createProducer();
    await getPrisma().producerProfile.delete({ where: { id: producer.profileId } });
    loginAs(producer);

    const response = await getProfile(getRequest("/api/v1/profiles/me"), undefined);

    expect(response.status).toBe(200);
    expect((await readBody(response)).data.profile.displayName).toBe(producer.name);
  });

  it("still answers 404 for an admin, who has no marketplace profile", async () => {
    loginAs(await createAdmin());

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { biography: "x" }),
      undefined,
    );

    expect(response.status).toBe(404);
  });

  it("does not let a rights holder mark themselves as verified", async () => {
    const rightsHolder = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    loginAs(rightsHolder);

    const response = await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { verificationStatus: "VERIFIED" }),
      undefined,
    );

    expect(response.status).toBe(400);
    const profile = await getPrisma().rightsHolderProfile.findUniqueOrThrow({
      where: { id: rightsHolder.profileId },
    });
    expect(profile.verificationStatus).toBe("UNVERIFIED");
  });

  it("only ever updates the caller's own profile", async () => {
    const other = await createRightsHolder();
    const caller = await createRightsHolder();
    loginAs(caller);

    await patchProfile(
      jsonRequest("PATCH", "/api/v1/profiles/me", { organizationName: "Renamed Label" }),
      undefined,
    );

    const otherProfile = await getPrisma().rightsHolderProfile.findUniqueOrThrow({
      where: { id: other.profileId },
    });
    expect(otherProfile.organizationName).not.toBe("Renamed Label");
  });

  it("answers 404 for an admin, who has no marketplace profile", async () => {
    loginAs(await createAdmin());

    expect((await getProfile(getRequest("/api/v1/profiles/me"), undefined)).status).toBe(404);
  });
});
