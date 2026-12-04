import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Every other integration test replaces Auth.js with a stand-in. This file
// switches the real library back on, to test the actual sign-in: the CSRF
// token, the password check, the encrypted session cookie and sign-out.
vi.unmock("@/lib/auth");

import { GET, POST } from "@/app/api/auth/[...nextauth]/route";
import { getPrisma } from "@/lib/prisma";
import { useCleanDatabase } from "../helpers/db";
import { createProducer, TEST_PASSWORD } from "../helpers/factories";

useCleanDatabase();

// These tests sign in with wrong passwords, missing CSRF tokens and a tampered
// cookie on purpose. Auth.js logs each refusal as "[auth][error] ..." with a
// stack trace, which reads like a failure in the test output. Those expected
// lines are dropped here; anything else still reaches the console.
//
// Auth.js writes the "[auth][error]" line with a colour code in front of it
// (so it does not start with "[auth]"), then the stack trace in a second,
// separate console.error call.
const realConsoleError = console.error;
const AUTH_LOG_LINE = /\[auth\]\[(?:error|cause|details)\]/;
const STACK_TRACE = /^\s*at\s/;
beforeAll(() => {
  let afterAuthLine = false;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    const first = typeof args[0] === "string" ? args[0] : "";
    if (AUTH_LOG_LINE.test(first)) {
      afterAuthLine = true;
      return;
    }
    // The stack trace that belongs to the Auth.js line just dropped.
    const isAuthStack = afterAuthLine && STACK_TRACE.test(first);
    afterAuthLine = false;
    if (isAuthStack) return;
    realConsoleError(...args);
  });
});
afterAll(() => {
  vi.restoreAllMocks();
});

const BASE = "http://localhost:3000";
const SESSION_COOKIE = "authjs.session-token";

/** A tiny cookie jar: remembers what the server sets, like a browser does. */
class CookieJar {
  private cookies = new Map<string, string>();

  store(response: Response): void {
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0] ?? "";
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      // Servers delete a cookie by setting it to an empty value.
      if (value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  set(name: string, value: string): void {
    this.cookies.set(name, value);
  }

  header(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

async function getCsrfToken(jar: CookieJar): Promise<string> {
  const response = await GET(
    new NextRequest(`${BASE}/api/auth/csrf`, { headers: { cookie: jar.header() } }),
  );
  jar.store(response);
  return (await response.json()).csrfToken;
}

function formPost(path: string, jar: CookieJar, fields: Record<string, string>) {
  return POST(
    new NextRequest(`${BASE}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: jar.header(),
      },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

async function signIn(jar: CookieJar, email: string, password: string): Promise<Response> {
  const csrfToken = await getCsrfToken(jar);
  const response = await formPost("/api/auth/callback/credentials", jar, {
    csrfToken,
    email,
    password,
  });
  jar.store(response);
  return response;
}

/** Asks Auth.js who the cookies belong to. */
async function readSession(jar: CookieJar) {
  const response = await GET(
    new NextRequest(`${BASE}/api/auth/session`, { headers: { cookie: jar.header() } }),
  );
  return response.json();
}

describe("signing in with Auth.js", () => {
  it("sets a session cookie that identifies the user", async () => {
    const producer = await createProducer({ email: "login@example.test" });
    const jar = new CookieJar();

    const response = await signIn(jar, "login@example.test", TEST_PASSWORD);
    const session = await readSession(jar);

    expect(response.status).toBe(302);
    expect(jar.get(SESSION_COOKIE)).toBeDefined();
    expect(session.user.id).toBe(producer.id);
    expect(session.user.email).toBe("login@example.test");
  });

  it("protects the cookie from scripts and cross-site requests", async () => {
    await createProducer({ email: "login@example.test" });
    const csrfJar = new CookieJar();
    const csrfToken = await getCsrfToken(csrfJar);

    const response = await formPost("/api/auth/callback/credentials", csrfJar, {
      csrfToken,
      email: "login@example.test",
      password: TEST_PASSWORD,
    });
    const sessionCookie = response.headers
      .getSetCookie()
      .find((header) => header.startsWith(`${SESSION_COOKIE}=`));

    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);
  });

  it("does not store the password, its hash or the role in the cookie", async () => {
    const producer = await createProducer({ email: "login@example.test" });
    const jar = new CookieJar();
    await signIn(jar, "login@example.test", TEST_PASSWORD);

    const cookie = jar.get(SESSION_COOKIE) ?? "";
    const session = await readSession(jar);

    // The cookie is encrypted: nothing readable appears in it.
    expect(cookie).not.toContain(producer.id);
    expect(cookie).not.toContain("login@example.test");
    expect(JSON.stringify(session)).not.toContain("passwordHash");
    expect(session.user).not.toHaveProperty("role");
  });

  it.each([
    ["a wrong password", "login@example.test", "wrong-password"],
    ["an unknown email", "nobody@example.test", TEST_PASSWORD],
  ])("gives no session for %s", async (_label, email, password) => {
    await createProducer({ email: "login@example.test" });
    const jar = new CookieJar();

    const response = await signIn(jar, email, password);

    expect(response.status).toBe(302);
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
    expect(await readSession(jar)).toBeNull();
  });

  it("answers a wrong password and an unknown email identically", async () => {
    await createProducer({ email: "login@example.test" });

    const wrongPassword = await signIn(new CookieJar(), "login@example.test", "wrong-password");
    const unknownEmail = await signIn(new CookieJar(), "nobody@example.test", TEST_PASSWORD);

    expect(wrongPassword.status).toBe(unknownEmail.status);
    expect(wrongPassword.headers.get("location")).toBe(unknownEmail.headers.get("location"));
  });

  it("gives no session to a suspended account", async () => {
    const producer = await createProducer({ email: "login@example.test" });
    await getPrisma().user.update({
      where: { id: producer.id },
      data: { accountStatus: "SUSPENDED" },
    });
    const jar = new CookieJar();

    await signIn(jar, "login@example.test", TEST_PASSWORD);

    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("refuses a sign-in without a valid CSRF token", async () => {
    await createProducer({ email: "login@example.test" });
    const jar = new CookieJar();
    await getCsrfToken(jar);

    const response = await formPost("/api/auth/callback/credentials", jar, {
      csrfToken: "forged-token",
      email: "login@example.test",
      password: TEST_PASSWORD,
    });
    jar.store(response);

    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("rejects a tampered session cookie", async () => {
    await createProducer({ email: "login@example.test" });
    const jar = new CookieJar();
    await signIn(jar, "login@example.test", TEST_PASSWORD);

    const original = jar.get(SESSION_COOKIE) ?? "";
    const middle = Math.floor(original.length / 2);
    const flipped = original[middle] === "A" ? "B" : "A";
    jar.set(SESSION_COOKIE, original.slice(0, middle) + flipped + original.slice(middle + 1));

    expect(await readSession(jar)).toBeNull();
  });

  it("ends the session on sign-out", async () => {
    await createProducer({ email: "login@example.test" });
    const jar = new CookieJar();
    await signIn(jar, "login@example.test", TEST_PASSWORD);
    expect(await readSession(jar)).not.toBeNull();

    const csrfToken = await getCsrfToken(jar);
    jar.store(await formPost("/api/auth/signout", jar, { csrfToken }));

    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
    expect(await readSession(jar)).toBeNull();
  });

  it("blocks further attempts after ten sign-ins from one address", async () => {
    const jar = new CookieJar();
    const csrfToken = await getCsrfToken(jar);
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await formPost("/api/auth/callback/credentials", jar, {
        csrfToken,
        email: "nobody@example.test",
        password: "guess-number-" + attempt,
      });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 10).every((status) => status === 302)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
