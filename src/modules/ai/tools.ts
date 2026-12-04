import { z } from "zod";
import type { Role } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";
import type { AuthUser } from "@/modules/auth/session";
import { listLicensingRequestsQuerySchema } from "@/modules/licensing/licensing.schemas";
import {
  formatMoney,
  getLicensingRequest,
  LEGAL_NOTICE,
  listLicensingRequests,
  listOffers,
} from "@/modules/licensing/licensing.service";
import { LICENSING_TRANSITIONS } from "@/modules/licensing/state-machine";
import { findSamples, type PublicSample } from "@/modules/samples/samples.repository";
import { listSamplesQuerySchema } from "@/modules/samples/samples.schemas";
import { listSamples } from "@/modules/samples/samples.service";
import { findUserById } from "@/modules/users/users.repository";
import { keywordRelevance, searchGuidesByKeyword } from "./knowledge-base";
import { type AiProvider, type AiToolDeclaration, tokenize } from "./provider";
import { retrieveContext, sampleToDocument, toSnippet } from "./rag.service";

/**
 * The assistant's tools. All of them are READ-ONLY.
 *
 * Security rules, enforced here and not left to the model:
 *   1. Who is asking comes only from the server-side `ToolContext`, built from
 *      the session. Tool arguments are strict Zod objects, so a model that
 *      sends `userId`, `role` or any other unexpected field is refused.
 *   2. Every tool calls the same services as the REST API, so the same
 *      ownership checks apply (a request you are not part of is "not found").
 *   3. A tool never throws into the model loop. Failures come back as a
 *      structured `{ ok: false, error, message }` result the model can read.
 */

/** Built by the server from the session. Never taken from model output. */
export type ToolContext = {
  userId: string | null;
  role: Role | null;
};

export type Citation = {
  type: "GUIDE" | "SAMPLE" | "LICENSING_REQUEST";
  id: string;
  title: string;
  /** In-app link, when the cited thing has a page. */
  url?: string;
  snippet?: string;
  similarity?: number;
};

export type ToolErrorCode =
  | "UNKNOWN_TOOL"
  | "INVALID_ARGUMENTS"
  | "AUTH_REQUIRED"
  | "NOT_APPLICABLE"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "TOOL_FAILED";

export type ToolResult =
  | { ok: true; data: unknown; citations?: Citation[] }
  | { ok: false; error: ToolErrorCode; message: string; details?: unknown };

export type ToolDeps = { provider?: AiProvider };

type ToolDefinition<Schema extends z.ZodType> = {
  declaration: AiToolDeclaration;
  schema: Schema;
  /** Private tools refuse guests before running. */
  requiresAuth: boolean;
  run: (args: z.infer<Schema>, ctx: ToolContext, deps: ToolDeps) => Promise<ToolResult>;
};

function defineTool<Schema extends z.ZodType>(tool: ToolDefinition<Schema>) {
  return tool;
}

const AUTH_REQUIRED_MESSAGE =
  "The user is not signed in. Licensing requests are private: ask them to sign in to see their own requests.";

/** Keeps long user-written text (terms, descriptions) from flooding the prompt. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}

/**
 * Loads the caller from the database. The role used for every decision is
 * the current one in the database, not the one the session claimed.
 */
async function loadActor(ctx: ToolContext): Promise<AuthUser | null> {
  if (!ctx.userId) return null;
  const user = await findUserById(getPrisma(), ctx.userId);
  return user && user.accountStatus === "ACTIVE" ? user : null;
}

function requestUrl(actor: AuthUser, id: string): string | undefined {
  if (actor.role === "PRODUCER") return `/producer/requests/${id}`;
  if (actor.role === "RIGHTS_HOLDER") return `/rights-holder/requests/${id}`;
  return undefined;
}

// ─────────────────────────── search_samples ───────────────────────────

const searchSamplesSchema = z
  .strictObject({
    query: z.string().trim().min(1).max(200).optional(),
    genre: z.string().trim().min(1).max(50).optional(),
    minBpm: z.number().int().min(20).max(300).optional(),
    maxBpm: z.number().int().min(20).max(300).optional(),
    musicalKey: z.string().trim().min(1).max(20).optional(),
    mood: z.string().trim().min(1).max(50).optional(),
    /** In major currency units (499 means ₹499), as people say prices. */
    maxPrice: z.number().min(0).max(10_000_000).optional(),
    /** Only samples whose rights holder an admin has verified. */
    verifiedOnly: z.boolean().optional(),
    limit: z.number().int().min(1).max(10).optional(),
  })
  .refine(
    (args) => args.minBpm === undefined || args.maxBpm === undefined || args.minBpm <= args.maxBpm,
    { path: ["minBpm"], message: "minBpm cannot be greater than maxBpm." },
  );

type SampleFilters = z.infer<typeof searchSamplesSchema>;

function toGenreSlug(genre: string): string {
  return genre
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The same filter semantics as GET /api/v1/samples, applied to semantic matches. */
function matchesFilters(sample: PublicSample, filters: SampleFilters): boolean {
  if (filters.genre && sample.genre.slug !== toGenreSlug(filters.genre)) return false;
  if (filters.musicalKey && sample.musicalKey?.toLowerCase() !== filters.musicalKey.toLowerCase()) {
    return false;
  }
  if (filters.minBpm !== undefined && (sample.bpm === null || sample.bpm < filters.minBpm)) return false;
  if (filters.maxBpm !== undefined && (sample.bpm === null || sample.bpm > filters.maxBpm)) return false;
  if (filters.maxPrice !== undefined && sample.priceMinor > Math.round(filters.maxPrice * 100)) {
    return false;
  }
  if (filters.mood && !sample.mood?.toLowerCase().includes(filters.mood.toLowerCase())) return false;
  if (filters.verifiedOnly && sample.rightsHolder.verificationStatus !== "VERIFIED") return false;
  return true;
}

function describeSample(sample: PublicSample, similarity?: number) {
  const verified = sample.rightsHolder.verificationStatus === "VERIFIED";
  return {
    id: sample.id,
    title: sample.title,
    genre: sample.genre.name,
    bpm: sample.bpm,
    musicalKey: sample.musicalKey,
    mood: sample.mood,
    rightsType: sample.rightsType,
    price: formatMoney(sample.priceMinor, sample.currency),
    priceMinor: sample.priceMinor,
    currency: sample.currency,
    rightsHolder: sample.rightsHolder.organizationName,
    verificationStatus: sample.rightsHolder.verificationStatus,
    verified,
    ...(verified
      ? {}
      : { warning: "The rights holder is not verified: their ownership claim has not been reviewed." }),
    url: `/samples/${sample.id}`,
    ...(similarity === undefined ? {} : { similarity }),
  };
}

const searchSamples = defineTool({
  requiresAuth: false,
  schema: searchSamplesSchema,
  declaration: {
    name: "search_samples",
    description:
      "Search ClearSample's published sample catalogue. Combine a natural-language description " +
      "(query) with optional filters. Returns real samples only, each with its rights holder's " +
      "verification status, the rights offered (master and/or publishing) and the listed price.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "What the user is looking for, in their words." },
        genre: { type: "string", description: "Genre name, e.g. hip hop, lo-fi, techno." },
        minBpm: { type: "integer", description: "Lowest tempo in BPM." },
        maxBpm: { type: "integer", description: "Highest tempo in BPM." },
        musicalKey: { type: "string", description: "Musical key, e.g. C minor or F#m." },
        mood: { type: "string", description: "Mood word, e.g. dark, uplifting, chill." },
        maxPrice: { type: "number", description: "Highest listed price in rupees (major units)." },
        verifiedOnly: {
          type: "boolean",
          description: "true to return only samples whose rights holder has been verified by an admin.",
        },
        limit: { type: "integer", description: "How many results, 1 to 10. Default 5." },
      },
    },
  },
  async run(args, _ctx, deps) {
    const limit = args.limit ?? 5;
    let matches: { sample: PublicSample; similarity?: number }[] | null = null;

    if (args.query) {
      // Semantic candidates from the vector index, best first...
      const hits = await retrieveContext(args.query, { sourceType: "SAMPLE", topK: 20 }, deps);
      const best = new Map<string, number>();
      for (const hit of hits) {
        if (hit.sourceId && !best.has(hit.sourceId)) best.set(hit.sourceId, hit.similarity);
      }
      if (best.size > 0) {
        // ...re-loaded from the catalogue, so only samples that are published
        // right now are returned, with their current data.
        const rows = await findSamples(getPrisma(), {
          where: { id: { in: [...best.keys()] }, status: "PUBLISHED", deletedAt: null },
          orderBy: [{ id: "asc" }],
          skip: 0,
          take: best.size,
        });
        matches = rows
          .filter((sample) => matchesFilters(sample, args))
          .map((sample) => ({ sample, similarity: best.get(sample.id) }))
          .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
      }
    }

    if (matches === null) {
      // No query, or nothing indexed yet: the catalogue's own filters, plus a
      // simple word match when there is a query.
      const page = await listSamples(
        null,
        listSamplesQuerySchema.parse({
          genre: args.genre ? toGenreSlug(args.genre) : undefined,
          minBpm: args.minBpm,
          maxBpm: args.maxBpm,
          key: args.musicalKey,
          maxPrice: args.maxPrice === undefined ? undefined : Math.round(args.maxPrice * 100),
          pageSize: 50,
        }),
      );
      const filtered = page.items.filter((sample) => matchesFilters(sample, args));
      if (args.query) {
        // Rank by shared words with the query; drop samples sharing none.
        const words = new Set(tokenize(args.query));
        matches = filtered
          .map((sample) => {
            const text = new Set(tokenize(sampleToDocument(sample)));
            let shared = 0;
            for (const word of words) if (text.has(word)) shared += 1;
            return { sample, shared };
          })
          .filter((match) => match.shared > 0)
          .sort((a, b) => b.shared - a.shared)
          .map(({ sample }) => ({ sample }));
      } else {
        matches = filtered.map((sample) => ({ sample }));
      }
    }

    const results = matches.slice(0, limit);
    return {
      ok: true,
      data: {
        count: results.length,
        samples: results.map(({ sample, similarity }) => describeSample(sample, similarity)),
        note: "Listed prices are asking prices. A sample may cover only master or only publishing rights.",
      },
      citations: results.map(({ sample, similarity }) => ({
        type: "SAMPLE" as const,
        id: sample.id,
        title: sample.title,
        url: `/samples/${sample.id}`,
        ...(similarity === undefined ? {} : { similarity }),
      })),
    };
  },
});

// ─────────────────────────── get_my_licensing_requests ───────────────────────────

const STATUS_VALUES = [
  "PENDING",
  "UNDER_REVIEW",
  "OFFER_SENT",
  "COUNTER_OFFERED",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "EXPIRED",
] as const;

const getMyRequests = defineTool({
  requiresAuth: true,
  schema: z.strictObject({
    status: z.enum(STATUS_VALUES).optional(),
    limit: z.number().int().min(1).max(10).optional(),
  }),
  declaration: {
    name: "get_my_licensing_requests",
    description:
      "List the signed-in user's own licensing requests: the ones a producer sent, or the ones a " +
      "rights holder received for their samples. Newest first. Requires a signed-in user.",
    parameters: {
      type: "object",
      properties: {
        status: { type: "string", enum: [...STATUS_VALUES], description: "Only this status." },
        limit: { type: "integer", description: "How many, 1 to 10. Default 5." },
      },
    },
  },
  async run(args, ctx) {
    const actor = await loadActor(ctx);
    if (!actor) return { ok: false, error: "AUTH_REQUIRED", message: AUTH_REQUIRED_MESSAGE };
    if (actor.role === "ADMIN") {
      return {
        ok: false,
        error: "NOT_APPLICABLE",
        message: "Admin accounts do not send or receive licensing requests.",
      };
    }

    // The same service and ownership rules as GET /api/v1/licensing-requests.
    const page = await listLicensingRequests(
      actor,
      listLicensingRequestsQuerySchema.parse({ status: args.status, pageSize: args.limit ?? 5 }),
    );
    return {
      ok: true,
      data: {
        viewerRole: actor.role,
        total: page.meta.total,
        requests: page.items.map((request) => ({
          id: request.id,
          status: request.status,
          sample: request.sample.title,
          rightsHolder: request.sample.rightsHolder.organizationName,
          rightsHolderVerification: request.sample.rightsHolder.verificationStatus,
          producer: request.producer.displayName,
          requestedLicenseType: request.requestedLicenseType,
          proposedPrice: formatMoney(request.proposedPriceMinor, request.currency),
          expiresAt: request.expiresAt.toISOString(),
          updatedAt: request.updatedAt.toISOString(),
          hasLicense: Boolean(request.license),
          url: requestUrl(actor, request.id),
        })),
      },
      citations: page.items.map((request) => ({
        type: "LICENSING_REQUEST" as const,
        id: request.id,
        title: `Request for "${request.sample.title}"`,
        url: requestUrl(actor, request.id),
      })),
    };
  },
});

// ─────────────────────────── explain_licensing_workflow ───────────────────────────

const explainWorkflow = defineTool({
  requiresAuth: false,
  schema: z.strictObject({ question: z.string().trim().min(3).max(500) }),
  declaration: {
    name: "explain_licensing_workflow",
    description:
      "Look up ClearSample's help guides: the licensing request states, offers and counteroffers, " +
      "master versus publishing rights, rights-holder verification, disputes and the assistant's " +
      "limits. Returns cited passages to ground the answer.",
    parameters: {
      type: "object",
      properties: { question: { type: "string", description: "The user's question." } },
      required: ["question"],
    },
  },
  async run(args, _ctx, deps) {
    // Hybrid retrieval: the closest chunks by meaning, re-ranked with the
    // question's rarer keywords, best four kept.
    const candidates = await retrieveContext(args.question, { sourceType: "GUIDE", topK: 8 }, deps);
    const chunks = candidates
      .map((chunk, index) => ({
        chunk,
        index,
        score: 0.5 * chunk.similarity + 0.5 * keywordRelevance(args.question, `${chunk.title} ${chunk.content}`),
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 4)
      .map(({ chunk }) => chunk);
    const passages =
      chunks.length > 0
        ? chunks.map((chunk) => ({
            guide: chunk.sourceId ?? chunk.id,
            title: chunk.title,
            text: chunk.content,
            similarity: chunk.similarity,
          }))
        : // The index has not been built yet: fall back to keyword matching
          // over the same documents, so guidance still works offline.
          searchGuidesByKeyword(args.question, 4).map(({ guide, chunk, score }) => ({
            guide: guide.slug,
            title: guide.title,
            text: chunk.content,
            similarity: Number(score.toFixed(4)),
          }));

    const citations = new Map<string, Citation>();
    for (const passage of passages) {
      if (!citations.has(passage.guide)) {
        citations.set(passage.guide, {
          type: "GUIDE",
          id: passage.guide,
          title: passage.title,
          snippet: toSnippet(passage.text),
          similarity: passage.similarity,
        });
      }
    }
    return { ok: true, data: { passages }, citations: [...citations.values()] };
  },
});

// ─────────────────────────── summarize_request_terms ───────────────────────────

const summarizeRequest = defineTool({
  requiresAuth: true,
  schema: z.strictObject({ requestId: z.uuid() }),
  declaration: {
    name: "summarize_request_terms",
    description:
      "Get the current terms of one licensing request the signed-in user takes part in (or any " +
      "request, for an admin): status, proposed price, the latest offer or counteroffer, any " +
      "license record and which moves each party could make next. Read-only.",
    parameters: {
      type: "object",
      properties: { requestId: { type: "string", description: "The licensing request id (UUID)." } },
      required: ["requestId"],
    },
  },
  async run(args, ctx) {
    const actor = await loadActor(ctx);
    if (!actor) return { ok: false, error: "AUTH_REQUIRED", message: AUTH_REQUIRED_MESSAGE };

    // getLicensingRequest only lets the producer, the sample's rights holder
    // and admins through; anyone else gets "not found".
    const request = await getLicensingRequest(actor, args.requestId);
    const offers = await listOffers(actor, args.requestId);
    const latest = offers.at(-1);
    const nextMoves = Object.entries(LICENSING_TRANSITIONS[request.status])
      .map(([to, parties]) => ({ to, by: (parties ?? []).filter((party) => party !== "SYSTEM") }))
      .filter((move) => move.by.length > 0);

    return {
      ok: true,
      data: {
        id: request.id,
        status: request.status,
        viewerRole: actor.role,
        sample: { id: request.sample.id, title: request.sample.title },
        listedPrice: formatMoney(request.sample.priceMinor, request.sample.currency),
        rightsHolder: request.sample.rightsHolder.organizationName,
        rightsHolderVerification: request.sample.rightsHolder.verificationStatus,
        producer: request.producer.displayName,
        requestedLicenseType: request.requestedLicenseType,
        proposedPrice: formatMoney(request.proposedPriceMinor, request.currency),
        intendedUsage: clip(request.intendedUsage, 600),
        expiresAt: request.expiresAt.toISOString(),
        offerCount: offers.length,
        latestOffer: latest
          ? {
              kind: latest.createdBy.role === "PRODUCER" ? "COUNTEROFFER" : "OFFER",
              madeBy: latest.createdBy.role,
              amount: formatMoney(latest.amountMinor, request.currency),
              terms: clip(latest.terms, 1500),
              status: latest.status,
              createdAt: latest.createdAt.toISOString(),
            }
          : null,
        license: request.license
          ? {
              status: request.license.status,
              agreedPrice: formatMoney(request.license.agreedPriceMinor, request.license.currency),
              licenseType: request.license.licenseType,
              issuedAt: request.license.issuedAt.toISOString(),
            }
          : null,
        possibleNextMoves: nextMoves,
        reminder:
          "Only the producer and the rights holder can make these moves, in the ClearSample workspace. " +
          "The assistant cannot.",
        legalNotice: LEGAL_NOTICE,
      },
      citations: [
        {
          type: "LICENSING_REQUEST",
          id: request.id,
          title: `Request for "${request.sample.title}"`,
          url: requestUrl(actor, request.id),
        },
      ],
    };
  },
});

// ─────────────────────────── Registry ───────────────────────────

const TOOLS: Record<string, ToolDefinition<any>> = {
  search_samples: searchSamples,
  get_my_licensing_requests: getMyRequests,
  explain_licensing_workflow: explainWorkflow,
  summarize_request_terms: summarizeRequest,
};

export const TOOL_NAMES = Object.keys(TOOLS);

/** Declarations sent to the model. Guests see every tool; private ones refuse at run time. */
export function getToolDeclarations(): AiToolDeclaration[] {
  return Object.values(TOOLS).map((tool) => tool.declaration);
}

/**
 * Validates and runs one tool call. Never throws: every failure becomes a
 * structured result the model can explain to the user.
 */
export async function executeTool(
  name: string,
  rawArgs: unknown,
  ctx: ToolContext,
  deps: ToolDeps = {},
): Promise<ToolResult> {
  const tool = TOOLS[name];
  if (!tool) return { ok: false, error: "UNKNOWN_TOOL", message: `There is no tool named "${name}".` };

  const parsed = tool.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      error: "INVALID_ARGUMENTS",
      message: "The tool arguments were invalid.",
      details: parsed.error.issues.map((issue: z.core.$ZodIssue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  if (tool.requiresAuth && !ctx.userId) {
    return { ok: false, error: "AUTH_REQUIRED", message: AUTH_REQUIRED_MESSAGE };
  }

  try {
    return await tool.run(parsed.data, ctx, deps);
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode === 404) return { ok: false, error: "NOT_FOUND", message: error.message };
      if (error.statusCode === 401) {
        return { ok: false, error: "AUTH_REQUIRED", message: AUTH_REQUIRED_MESSAGE };
      }
      if (error.statusCode === 403) return { ok: false, error: "FORBIDDEN", message: error.message };
      // Provider rate limits must reach the assistant, which reports a 429.
      if (error.statusCode === 429 || error.statusCode === 503) throw error;
    }
    logger.error("AI tool failed", error, { tool: name });
    return { ok: false, error: "TOOL_FAILED", message: "The tool failed. Try again later." };
  }
}
