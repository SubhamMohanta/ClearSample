import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as chatRoute } from "@/app/api/v1/ai/chat/route";
import { POST as postRequest } from "@/app/api/v1/licensing-requests/route";
import { POST as postOffer } from "@/app/api/v1/offers/route";
import { getPrisma } from "@/lib/prisma";
import {
  aiChatBurstLimiter,
  aiChatDailyLimiter,
  MAX_TOOL_HOPS,
} from "@/modules/ai/assistant.service";
import {
  AiBlockedError,
  AiProviderError,
  AiRateLimitError,
  MockAiProvider,
  setAiProviderForTesting,
} from "@/modules/ai/provider";
import { executeTool, type ToolContext } from "@/modules/ai/tools";
import { loginAs, logout } from "../../helpers/auth";
import { useCleanDatabase } from "../../helpers/db";
import {
  createAdmin,
  createProducer,
  createRightsHolder,
  createSample,
  licensingRequestInput,
} from "../../helpers/factories";
import { jsonRequest, readBody } from "../../helpers/http";

useCleanDatabase();

beforeEach(() => {
  aiChatBurstLimiter.reset();
  aiChatDailyLimiter.reset();
  setAiProviderForTesting(new MockAiProvider());
});

afterEach(() => {
  setAiProviderForTesting(undefined);
});

type TestUser = { id: string; role: "PRODUCER" | "RIGHTS_HOLDER" | "ADMIN" };
const ctxFor = (user: TestUser): ToolContext => ({ userId: user.id, role: user.role });
const guest: ToolContext = { userId: null, role: null };

async function createRequestAs(producer: { id: string }, sampleId: string): Promise<string> {
  loginAs(producer);
  const response = await postRequest(
    jsonRequest("POST", "/api/v1/licensing-requests", licensingRequestInput(sampleId)),
    undefined,
  );
  const body = await readBody(response);
  logout();
  return body.data.id;
}

/** Two producers, each with a request for a sample of a different rights holder. */
async function setupTwoNegotiations() {
  const holderA = await createRightsHolder();
  const holderB = await createRightsHolder();
  const producerA = await createProducer();
  const producerB = await createProducer();
  const sampleA = await createSample(holderA.profileId, { title: "Sample of holder A" });
  const sampleB = await createSample(holderB.profileId, { title: "Sample of holder B" });
  const requestA = await createRequestAs(producerA, sampleA.id);
  const requestB = await createRequestAs(producerB, sampleB.id);
  return { holderA, holderB, producerA, producerB, requestA, requestB };
}

function chat(body: unknown, headers: Record<string, string> = {}) {
  const request = jsonRequest("POST", "/api/v1/ai/chat", body);
  for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
  return chatRoute(request, undefined);
}

async function usageLogs() {
  return getPrisma().aiUsageLog.findMany({ orderBy: { createdAt: "asc" } });
}

describe("get_my_licensing_requests", () => {
  it("returns only the caller's own requests, for producers and rights holders", async () => {
    const { producerA, holderB, requestA, requestB } = await setupTwoNegotiations();

    const asProducer = await executeTool("get_my_licensing_requests", {}, ctxFor(producerA));
    expect(asProducer.ok).toBe(true);
    const producerIds = asProducer.ok ? (asProducer.data as { requests: { id: string }[] }).requests.map((r) => r.id) : [];
    expect(producerIds).toEqual([requestA]);

    const asHolder = await executeTool("get_my_licensing_requests", {}, ctxFor(holderB));
    const holderIds = asHolder.ok ? (asHolder.data as { requests: { id: string }[] }).requests.map((r) => r.id) : [];
    expect(holderIds).toEqual([requestB]);
  });

  it("denies guests, admins, unknown and suspended accounts", async () => {
    await setupTwoNegotiations();
    expect(await executeTool("get_my_licensing_requests", {}, guest)).toMatchObject({ ok: false, error: "AUTH_REQUIRED" });

    const admin = await createAdmin();
    expect(await executeTool("get_my_licensing_requests", {}, ctxFor(admin))).toMatchObject({
      ok: false,
      error: "NOT_APPLICABLE",
    });

    const unknown = { userId: "00000000-0000-4000-8000-000000000000", role: "PRODUCER" as const };
    expect(await executeTool("get_my_licensing_requests", {}, unknown)).toMatchObject({ ok: false, error: "AUTH_REQUIRED" });

    const suspended = await createProducer();
    await getPrisma().user.update({ where: { id: suspended.id }, data: { accountStatus: "SUSPENDED" } });
    expect(await executeTool("get_my_licensing_requests", {}, ctxFor(suspended))).toMatchObject({
      ok: false,
      error: "AUTH_REQUIRED",
    });
  });

  it("uses the database role, not the role in the context", async () => {
    const { producerA, requestA } = await setupTwoNegotiations();
    // A forged context claiming ADMIN still sees only the producer's own requests.
    const forged: ToolContext = { userId: producerA.id, role: "ADMIN" };
    const result = await executeTool("get_my_licensing_requests", {}, forged);
    expect(result.ok && (result.data as { requests: { id: string }[] }).requests.map((r) => r.id)).toEqual([requestA]);
  });
});

describe("summarize_request_terms", () => {
  it("blocks a producer from another producer's request without revealing it exists", async () => {
    const { producerA, requestB } = await setupTwoNegotiations();
    const result = await executeTool("summarize_request_terms", { requestId: requestB }, ctxFor(producerA));
    expect(result).toEqual({ ok: false, error: "NOT_FOUND", message: "Licensing request not found." });
  });

  it("blocks a rights holder from a request for someone else's sample", async () => {
    const { holderA, requestB } = await setupTwoNegotiations();
    const result = await executeTool("summarize_request_terms", { requestId: requestB }, ctxFor(holderA));
    expect(result).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });

  it("denies guests", async () => {
    const { requestA } = await setupTwoNegotiations();
    expect(await executeTool("summarize_request_terms", { requestId: requestA }, guest)).toMatchObject({
      ok: false,
      error: "AUTH_REQUIRED",
    });
  });

  it("summarises the latest offer for both participants and for admins", async () => {
    const { producerA, holderA, requestA } = await setupTwoNegotiations();
    const db = getPrisma();
    await db.licensingRequest.update({ where: { id: requestA }, data: { status: "UNDER_REVIEW" } });
    loginAs(holderA);
    await postOffer(
      jsonRequest("POST", "/api/v1/offers", {
        licensingRequestId: requestA,
        amountMinor: 60_000,
        terms: "Non-exclusive, one single, credit required.",
      }),
      undefined,
    );
    logout();

    for (const user of [producerA, holderA, await createAdmin()]) {
      const result = await executeTool("summarize_request_terms", { requestId: requestA }, ctxFor(user));
      expect(result.ok, user.role).toBe(true);
      if (!result.ok) continue;
      expect(result.data).toMatchObject({
        id: requestA,
        status: "OFFER_SENT",
        latestOffer: { kind: "OFFER", madeBy: "RIGHTS_HOLDER", status: "PENDING" },
        legalNotice: expect.stringMatching(/does not provide legal advice/),
      });
      // The state machine's next moves: only the producer may accept this offer.
      const moves = (result.data as { possibleNextMoves: { to: string; by: string[] }[] }).possibleNextMoves;
      expect(moves).toContainEqual({ to: "APPROVED", by: ["PRODUCER"] });
    }

    // The tool is read-only: nothing changed.
    expect((await db.licensingRequest.findUniqueOrThrow({ where: { id: requestA } })).status).toBe("OFFER_SENT");
  });
});

describe("POST /api/v1/ai/chat", () => {
  it("answers a guest with workflow guidance, citations and the disclaimer, and logs usage", async () => {
    const response = await chat({ message: "How does a counteroffer work?" });
    expect(response.status).toBe(200);
    const { data } = await readBody(response);

    expect(data.answer).toEqual(expect.any(String));
    expect(data.toolCalls).toEqual([{ name: "explain_licensing_workflow", ok: true }]);
    expect(data.citations.length).toBeGreaterThan(0);
    expect(data.citations[0]).toMatchObject({ type: "GUIDE", id: expect.any(String), title: expect.any(String) });
    expect(data.disclaimer).toMatch(/not legal advice/);
    expect(data.usage).toMatchObject({ provider: "mock", model: "mock-chat", status: "SUCCESS" });
    expect(data.usage.totalTokens).toBeGreaterThan(0);

    const [log] = await usageLogs();
    expect(log).toMatchObject({
      userId: null,
      role: "GUEST",
      provider: "mock",
      model: "mock-chat",
      status: "SUCCESS",
      toolsCalled: ["explain_licensing_workflow"],
      errorCode: null,
    });
    expect(log?.totalTokens).toBe(data.usage.totalTokens);
  });

  it("gives a guest an auth-required tool result for private tools", async () => {
    setAiProviderForTesting(
      new MockAiProvider({
        script: [{ toolCalls: [{ name: "get_my_licensing_requests", args: {} }] }, { text: "Please sign in." }],
      }),
    );
    const { data } = await readBody(await chat({ message: "Show my requests" }));
    expect(data.toolCalls).toEqual([{ name: "get_my_licensing_requests", ok: false, error: "AUTH_REQUIRED" }]);
  });

  it("runs private tools as the signed-in user only", async () => {
    const { producerA, requestA, requestB } = await setupTwoNegotiations();
    const provider = new MockAiProvider({
      script: [
        {
          toolCalls: [
            { name: "summarize_request_terms", args: { requestId: requestB } },
            { name: "summarize_request_terms", args: { requestId: requestA } },
          ],
        },
        { text: "Done." },
      ],
    });
    setAiProviderForTesting(provider);
    loginAs(producerA);

    const { data } = await readBody(await chat({ message: "Compare my two requests" }));
    expect(data.toolCalls).toEqual([
      { name: "summarize_request_terms", ok: false, error: "NOT_FOUND" },
      { name: "summarize_request_terms", ok: true },
    ]);
    // Only the producer's own request is cited.
    expect(data.citations.map((citation: { id: string }) => citation.id)).toEqual([requestA]);

    // The model saw "not found" for the other request and no data about it.
    const toolMessage = provider.calls[1]?.messages.at(-1);
    expect(JSON.stringify(toolMessage)).not.toContain("Sample of holder B");

    const [log] = await usageLogs();
    expect(log).toMatchObject({ userId: producerA.id, role: "PRODUCER", status: "SUCCESS" });
  });

  it("stops after 3 rounds of tool calls and forces a final answer", async () => {
    const looping = Array.from({ length: 10 }, () => ({
      toolCalls: [{ name: "explain_licensing_workflow", args: { question: "again and again" } }],
    }));
    const provider = new MockAiProvider({ script: looping });
    setAiProviderForTesting(provider);

    const response = await chat({ message: "Loop forever" });
    expect(response.status).toBe(200);
    const { data } = await readBody(response);

    expect(data.toolCalls).toHaveLength(MAX_TOOL_HOPS);
    expect(provider.calls).toHaveLength(MAX_TOOL_HOPS + 1);
    expect(provider.calls.at(-1)?.toolMode).toBe("none");
    expect(data.answer.length).toBeGreaterThan(0);
  });

  it("maps a provider quota error to a friendly 429 and logs it", async () => {
    setAiProviderForTesting(new MockAiProvider({ script: [{ error: new AiRateLimitError(30) }] }));

    const response = await chat({ message: "Find me a sample" });
    expect(response.status).toBe(429);
    const body = await readBody(response);
    expect(body.error).toMatchObject({ code: "RATE_LIMITED", details: { retryAfterSeconds: 30 } });

    const [log] = await usageLogs();
    expect(log).toMatchObject({ status: "RATE_LIMITED", errorCode: "PROVIDER_QUOTA" });
  });

  it("rate limits each caller and logs the refused calls", async () => {
    const headers = { "x-forwarded-for": "203.0.113.7" };
    for (let i = 0; i < 10; i += 1) {
      expect((await chat({ message: "What is a master right?" }, headers)).status).toBe(200);
    }
    const refused = await chat({ message: "What is a master right?" }, headers);
    expect(refused.status).toBe(429);

    // Another caller is not affected.
    expect((await chat({ message: "What is a master right?" }, { "x-forwarded-for": "198.51.100.1" })).status).toBe(200);

    const logs = await usageLogs();
    expect(logs).toHaveLength(12);
    expect(logs.filter((log) => log.status === "RATE_LIMITED")).toHaveLength(1);
    expect(logs.find((log) => log.status === "RATE_LIMITED")).toMatchObject({
      errorCode: "LOCAL_RATE_LIMIT",
      totalTokens: 0,
    });
  });

  it("turns a safety block into a polite refusal and logs BLOCKED", async () => {
    setAiProviderForTesting(new MockAiProvider({ script: [{ error: new AiBlockedError("SAFETY") }] }));
    const response = await chat({ message: "Something unsafe" });
    expect(response.status).toBe(200);
    const { data } = await readBody(response);
    expect(data.answer).toMatch(/can't help/);
    expect(data.usage.status).toBe("BLOCKED");
    expect((await usageLogs())[0]).toMatchObject({ status: "BLOCKED", errorCode: "SAFETY_BLOCK" });
  });

  it("returns 503 and logs ERROR when the provider is unavailable", async () => {
    setAiProviderForTesting(new MockAiProvider({ script: [{ error: new AiProviderError(500) }] }));
    const response = await chat({ message: "Hello" });
    expect(response.status).toBe(503);
    expect((await usageLogs())[0]).toMatchObject({ status: "ERROR", errorCode: "PROVIDER_500" });
  });

  it("records the model that actually answered when the provider fell back", async () => {
    setAiProviderForTesting(
      new MockAiProvider({
        script: [
          { toolCalls: [{ name: "explain_licensing_workflow", args: { question: "How do offers work?" } }] },
          { text: "Answered by the fallback.", model: "fallback-model" },
        ],
      }),
    );

    const { data } = await readBody(await chat({ message: "How do offers work?" }));
    expect(data.usage.model).toBe("fallback-model");
    expect((await usageLogs())[0]).toMatchObject({ model: "fallback-model", status: "SUCCESS" });
  });

  it("writes exactly one usage log per chat call", async () => {
    await chat({ message: "Find dark samples" });
    await chat({ message: "How does verification work?" });
    await chat({ message: "Hello there" });
    expect(await usageLogs()).toHaveLength(3);
  });

  it("rejects invalid input with 400 before calling the model", async () => {
    const provider = new MockAiProvider();
    setAiProviderForTesting(provider);
    expect((await chat({ message: "" })).status).toBe(400);
    expect((await chat({ message: "hi", userId: "someone" })).status).toBe(400);
    expect(provider.calls).toHaveLength(0);
  });

  it("treats a suspended account as a guest", async () => {
    const { producerA } = await setupTwoNegotiations();
    await getPrisma().user.update({ where: { id: producerA.id }, data: { accountStatus: "SUSPENDED" } });
    loginAs(producerA);
    const { data } = await readBody(await chat({ message: "Show my licensing requests" }));
    expect(data.toolCalls).toEqual([{ name: "get_my_licensing_requests", ok: false, error: "AUTH_REQUIRED" }]);
    expect((await usageLogs())[0]).toMatchObject({ userId: null, role: "GUEST" });
  });
});
