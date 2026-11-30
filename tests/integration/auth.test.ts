import { describe, expect, it } from "vitest";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { GET as getSession } from "@/app/api/v1/auth/session/route";
import { getPrisma } from "@/lib/prisma";
import { verifyCredentials } from "@/modules/auth/auth.service";
import { loginAs } from "../helpers/auth";
import { useCleanDatabase } from "../helpers/db";
import { createProducer, TEST_PASSWORD } from "../helpers/factories";
import { getRequest, jsonRequest, readBody } from "../helpers/http";

useCleanDatabase();

const validBody = {
  name: "Asha Rao",
  email: "asha@example.test",
  password: "a-long-enough-password",
  role: "PRODUCER",
};

function postRegister(body: unknown) {
  return register(jsonRequest("POST", "/api/v1/auth/register", body), undefined);
}

describe("POST /api/v1/auth/register", () => {
  it("creates a producer account with a matching profile", async () => {
    const response = await postRegister(validBody);
    const body = await readBody(response);

    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({
      name: "Asha Rao",
      email: "asha@example.test",
      role: "PRODUCER",
      accountStatus: "ACTIVE",
    });

    const profile = await getPrisma().producerProfile.findUnique({
      where: { userId: body.data.id },
    });
    expect(profile?.displayName).toBe("Asha Rao");
  });

  it("creates a rights holder as UNVERIFIED", async () => {
    const response = await postRegister({ ...validBody, role: "RIGHTS_HOLDER" });
    const body = await readBody(response);

    const profile = await getPrisma().rightsHolderProfile.findUnique({
      where: { userId: body.data.id },
    });
    expect(profile?.verificationStatus).toBe("UNVERIFIED");
  });

  it("stores a bcrypt hash, never the plain password", async () => {
    await postRegister(validBody);

    const user = await getPrisma().user.findUniqueOrThrow({ where: { email: validBody.email } });
    expect(user.passwordHash).not.toBe(validBody.password);
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it("never returns the password or its hash", async () => {
    const response = await postRegister(validBody);
    const text = await response.text();

    expect(text).not.toContain("password");
    expect(text).not.toContain("$2b$");
  });

  it("normalises the email to lower case", async () => {
    const response = await postRegister({ ...validBody, email: "  Asha@Example.TEST " });

    expect((await readBody(response)).data.email).toBe("asha@example.test");
  });

  it("rejects a duplicate email, ignoring letter case", async () => {
    await postRegister(validBody);
    const response = await postRegister({ ...validBody, email: "ASHA@example.test" });

    expect(response.status).toBe(409);
    expect((await readBody(response)).error.code).toBe("CONFLICT");
    expect(await getPrisma().user.count()).toBe(1);
  });

  it("refuses to create an ADMIN account", async () => {
    const response = await postRegister({ ...validBody, role: "ADMIN" });

    expect(response.status).toBe(400);
    expect(await getPrisma().user.count()).toBe(0);
  });

  it("rejects unknown fields such as accountStatus (mass assignment)", async () => {
    const response = await postRegister({ ...validBody, accountStatus: "SUSPENDED" });

    expect(response.status).toBe(400);
    expect(await getPrisma().user.count()).toBe(0);
  });

  it.each([
    ["an invalid email", { email: "not-an-email" }],
    ["a short password", { password: "short" }],
    ["a missing name", { name: "" }],
  ])("rejects %s with a validation error", async (_label, change) => {
    const response = await postRegister({ ...validBody, ...change });
    const body = await readBody(response);

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.length).toBeGreaterThan(0);
  });

  it("rejects a body that is not JSON", async () => {
    const request = new Request("http://localhost/api/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify(validBody),
    });

    expect((await register(request, undefined)).status).toBe(415);
  });

  it("writes an audit log entry", async () => {
    const response = await postRegister(validBody);
    const { data } = await readBody(response);

    const log = await getPrisma().auditLog.findFirst({ where: { entityId: data.id } });
    expect(log?.action).toBe("USER_REGISTERED");
  });

  it("limits repeated attempts from one address", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await postRegister({ ...validBody, email: `user${attempt}@example.test` });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 10).every((status) => status === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe("verifyCredentials (the check behind login)", () => {
  it("returns the user for a correct email and password", async () => {
    const producer = await createProducer({ email: "login@example.test" });

    const user = await verifyCredentials("login@example.test", TEST_PASSWORD);

    expect(user?.id).toBe(producer.id);
    expect(user).not.toHaveProperty("passwordHash");
  });

  it("accepts the email in any letter case", async () => {
    await createProducer({ email: "login@example.test" });

    expect(await verifyCredentials("LOGIN@Example.test", TEST_PASSWORD)).not.toBeNull();
  });

  it("returns null for a wrong password", async () => {
    await createProducer({ email: "login@example.test" });

    expect(await verifyCredentials("login@example.test", "wrong-password")).toBeNull();
  });

  it("returns null for an unknown email", async () => {
    expect(await verifyCredentials("nobody@example.test", TEST_PASSWORD)).toBeNull();
  });

  it("returns null for a suspended account, even with the right password", async () => {
    const producer = await createProducer({ email: "login@example.test" });
    await getPrisma().user.update({
      where: { id: producer.id },
      data: { accountStatus: "SUSPENDED" },
    });

    expect(await verifyCredentials("login@example.test", TEST_PASSWORD)).toBeNull();
  });

  it("returns null for malformed input instead of throwing", async () => {
    expect(await verifyCredentials(undefined, undefined)).toBeNull();
    expect(await verifyCredentials({ $ne: null }, ["x"])).toBeNull();
  });
});

describe("GET /api/v1/auth/session", () => {
  it("returns null when nobody is logged in", async () => {
    const response = await getSession(getRequest("/api/v1/auth/session"), undefined);

    expect(response.status).toBe(200);
    expect((await readBody(response)).data).toEqual({ user: null });
  });

  it("returns the logged-in user without the password hash", async () => {
    const producer = await createProducer();
    loginAs(producer);

    const response = await getSession(getRequest("/api/v1/auth/session"), undefined);
    const body = await readBody(response);

    expect(body.data.user).toMatchObject({ id: producer.id, role: "PRODUCER" });
    expect(body.data.user).not.toHaveProperty("passwordHash");
  });
});
