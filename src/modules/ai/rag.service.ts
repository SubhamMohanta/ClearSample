import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { KnowledgeSourceType } from "@/generated/prisma/enums";
import { type DbClient, getPrisma } from "@/lib/prisma";
import { findSamples, type PublicSample } from "@/modules/samples/samples.repository";
import { chunkText, GUIDE_DOCUMENTS } from "./knowledge-base";
import { type AiProvider, EMBEDDING_DIMENSIONS, getAiProvider } from "./provider";

/**
 * Retrieval-augmented generation (RAG) storage and search.
 *
 * Text is split into chunks, each chunk is embedded once, and the vector is
 * stored in knowledge_chunks (pgvector). A question is embedded the same way
 * and matched by cosine similarity: 1 - (embedding <=> query).
 *
 * The `embedding` column is not visible to Prisma's query builder, so every
 * statement that touches it is parameterised raw SQL written here.
 */

export type ChunkSourceType = KnowledgeSourceType;

export type RetrievedChunk = {
  id: string;
  title: string;
  sourceType: ChunkSourceType;
  sourceId: string | null;
  chunkIndex: number;
  snippet: string;
  content: string;
  /** Cosine similarity, from -1 to 1 (1 = same direction). */
  similarity: number;
};

export type IndexResult = {
  sourceType: ChunkSourceType;
  /** Chunks whose text or embedding model changed, so they were embedded again. */
  embedded: number;
  /** Chunks already up to date (no embedding call made). */
  unchanged: number;
  /** Stale chunks deleted (removed guides, unpublished samples, shorter texts). */
  removed: number;
};

export type IndexOptions = {
  provider?: AiProvider;
  db?: DbClient;
  /** Texts per embedding call. */
  batchSize?: number;
  /** Pause between embedding calls, to stay well inside free-tier rate limits. */
  delayMs?: number;
  /** Progress messages (the CLI script prints them). */
  onProgress?: (message: string) => void;
};

/** Default pause between embedding calls: generous for Gemini, none for the mock. */
function defaultDelayMs(provider: AiProvider): number {
  return provider.name === "gemini" ? 1500 : 0;
}

const SNIPPET_LENGTH = 320;

/** pgvector's text format: "[0.1,0.2,...]". Rejects anything that is not 768 finite numbers. */
export function toVectorLiteral(vector: readonly number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS || !vector.every(Number.isFinite)) {
    throw new Error(`An embedding must be ${EMBEDDING_DIMENSIONS} finite numbers.`);
  }
  return `[${vector.join(",")}]`;
}

/** A short, single-line excerpt of a chunk for citations. */
export function toSnippet(content: string, length = SNIPPET_LENGTH): string {
  const flat = content.replace(/\s+/g, " ").trim();
  if (flat.length <= length) return flat;
  const cut = flat.slice(0, length);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > length * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function hashContent(embeddingModel: string, text: string): string {
  return createHash("sha256").update(embeddingModel).update("\u0000").update(text).digest("hex");
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ─────────────────────────── Indexing ───────────────────────────

type DesiredChunk = {
  sourceId: string;
  chunkIndex: number;
  title: string;
  content: string;
  /** What is actually embedded: the title gives a chunk its context. */
  embedInput: string;
  metadata: Record<string, unknown>;
};

/**
 * Makes the stored chunks of one source type match `desired` exactly:
 * embeds only new or changed chunks, upserts them, and deletes the rest.
 * Running it twice in a row makes no embedding calls the second time.
 */
async function syncChunks(
  sourceType: ChunkSourceType,
  desired: DesiredChunk[],
  options: IndexOptions,
): Promise<IndexResult> {
  const db = options.db ?? getPrisma();
  const provider = options.provider ?? getAiProvider();
  const batchSize = Math.max(1, options.batchSize ?? 20);
  const delayMs = options.delayMs ?? defaultDelayMs(provider);

  const existing = await db.$queryRaw<
    { id: string; source_id: string | null; chunk_index: number; content_hash: string | null }[]
  >(Prisma.sql`
    SELECT id, source_id, chunk_index, metadata->>'contentHash' AS content_hash
    FROM knowledge_chunks
    WHERE source_type = ${sourceType}::"KnowledgeSourceType"
  `);
  const existingByKey = new Map(existing.map((row) => [`${row.source_id}#${row.chunk_index}`, row]));

  const withHashes = desired.map((chunk) => ({
    ...chunk,
    contentHash: hashContent(provider.embeddingModel, chunk.embedInput),
  }));
  const toEmbed = withHashes.filter(
    (chunk) => existingByKey.get(`${chunk.sourceId}#${chunk.chunkIndex}`)?.content_hash !== chunk.contentHash,
  );

  for (let start = 0; start < toEmbed.length; start += batchSize) {
    if (start > 0 && delayMs > 0) await sleep(delayMs);
    const batch = toEmbed.slice(start, start + batchSize);
    const vectors = await provider.embedText(
      batch.map((chunk) => chunk.embedInput),
      "document",
    );

    for (const [position, chunk] of batch.entries()) {
      const vector = vectors[position];
      if (!vector) throw new Error("The embedding provider returned too few vectors.");
      const metadata = {
        ...chunk.metadata,
        contentHash: chunk.contentHash,
        embeddingModel: provider.embeddingModel,
      };
      await db.$executeRaw(Prisma.sql`
        INSERT INTO knowledge_chunks
          (id, source_type, source_id, chunk_index, title, content, metadata, embedding, created_at, updated_at)
        VALUES (
          gen_random_uuid(), ${sourceType}::"KnowledgeSourceType", ${chunk.sourceId}, ${chunk.chunkIndex},
          ${chunk.title}, ${chunk.content}, ${JSON.stringify(metadata)}::jsonb,
          ${toVectorLiteral(vector)}::vector, now(), now()
        )
        ON CONFLICT (source_type, source_id, chunk_index) DO UPDATE SET
          title = EXCLUDED.title,
          content = EXCLUDED.content,
          metadata = EXCLUDED.metadata,
          embedding = EXCLUDED.embedding,
          updated_at = now()
      `);
    }
    options.onProgress?.(
      `${sourceType}: embedded ${Math.min(start + batchSize, toEmbed.length)}/${toEmbed.length} changed chunks`,
    );
  }

  const desiredKeys = new Set(desired.map((chunk) => `${chunk.sourceId}#${chunk.chunkIndex}`));
  const staleIds = existing
    .filter((row) => !desiredKeys.has(`${row.source_id}#${row.chunk_index}`))
    .map((row) => row.id);
  if (staleIds.length > 0) {
    await db.$executeRaw(Prisma.sql`
      DELETE FROM knowledge_chunks WHERE id IN (${Prisma.join(staleIds.map((id) => Prisma.sql`${id}::uuid`))})
    `);
  }

  return {
    sourceType,
    embedded: toEmbed.length,
    unchanged: desired.length - toEmbed.length,
    removed: staleIds.length,
  };
}

/** Indexes the help documents in knowledge-base.ts. Idempotent. */
export async function indexKnowledgeBase(options: IndexOptions = {}): Promise<IndexResult> {
  const desired = GUIDE_DOCUMENTS.flatMap((guide) =>
    chunkText(guide.content).map(
      (chunk): DesiredChunk => ({
        sourceId: guide.slug,
        chunkIndex: chunk.index,
        title: guide.title,
        content: chunk.content,
        embedInput: `${guide.title}\n\n${chunk.content}`,
        metadata: { slug: guide.slug },
      }),
    ),
  );
  return syncChunks("GUIDE", desired, options);
}

/** The searchable text of a sample: its musical facts plus its description. */
export function sampleToDocument(sample: PublicSample): string {
  const facts = [
    `Genre: ${sample.genre.name}`,
    sample.mood ? `Mood: ${sample.mood}` : null,
    sample.bpm ? `Tempo: ${sample.bpm} BPM` : null,
    sample.musicalKey ? `Key: ${sample.musicalKey}` : null,
    `Rights offered: ${sample.rightsType.replace(/_/g, " ").toLowerCase()}`,
  ].filter(Boolean);
  return `${sample.title}\n${facts.join(". ")}.\n\n${sample.description}`;
}

/**
 * Indexes every published, non-deleted sample. Chunks of samples that were
 * unpublished, archived or deleted since the last run are removed. Idempotent.
 */
export async function indexSamples(options: IndexOptions = {}): Promise<IndexResult> {
  const db = options.db ?? getPrisma();
  const pageSize = 100;
  const samples: PublicSample[] = [];
  for (let skip = 0; ; skip += pageSize) {
    const page = await findSamples(db, {
      where: { status: "PUBLISHED", deletedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip,
      take: pageSize,
    });
    samples.push(...page);
    if (page.length < pageSize) break;
  }

  const desired = samples.flatMap((sample) =>
    // A sample is short; cap it at three chunks so one long description
    // cannot dominate the index or the embedding quota.
    chunkText(sampleToDocument(sample), { maxChars: 1500 })
      .slice(0, 3)
      .map(
        (chunk): DesiredChunk => ({
          sourceId: sample.id,
          chunkIndex: chunk.index,
          title: sample.title,
          content: chunk.content,
          embedInput: chunk.content,
          metadata: { genre: sample.genre.slug },
        }),
      ),
  );
  return syncChunks("SAMPLE", desired, { ...options, db });
}

// ─────────────────────────── Retrieval ───────────────────────────

export type RetrieveOptions = {
  topK?: number;
  sourceType?: ChunkSourceType;
  /** Drop matches below this cosine similarity. */
  minSimilarity?: number;
};

/**
 * Finds the chunks closest in meaning to `query`, best first.
 *
 * Only chunks embedded with the current provider's model are compared:
 * vectors from different models live in different spaces and their
 * similarity would be meaningless.
 */
export async function retrieveContext(
  query: string,
  options: RetrieveOptions = {},
  deps: { provider?: AiProvider; db?: DbClient } = {},
): Promise<RetrievedChunk[]> {
  const text = query.trim();
  if (!text) return [];
  const provider = deps.provider ?? getAiProvider();
  const db = deps.db ?? getPrisma();
  const topK = Math.min(Math.max(Math.trunc(options.topK ?? 5), 1), 20);

  const [vector] = await provider.embedText([text.slice(0, 2000)], "query");
  if (!vector) return [];
  const literal = toVectorLiteral(vector);

  const rows = await db.$queryRaw<
    {
      id: string;
      title: string;
      source_type: ChunkSourceType;
      source_id: string | null;
      chunk_index: number;
      content: string;
      similarity: number;
    }[]
  >(Prisma.sql`
    SELECT id, title, source_type, source_id, chunk_index, content,
           (1 - (embedding <=> ${literal}::vector))::float8 AS similarity
    FROM knowledge_chunks
    WHERE metadata->>'embeddingModel' = ${provider.embeddingModel}
    ${options.sourceType ? Prisma.sql`AND source_type = ${options.sourceType}::"KnowledgeSourceType"` : Prisma.empty}
    ORDER BY embedding <=> ${literal}::vector, id
    LIMIT ${topK}
  `);

  const minSimilarity = options.minSimilarity ?? -1;
  return rows
    .filter((row) => row.similarity >= minSimilarity)
    .map((row) => ({
      id: row.id,
      title: row.title,
      sourceType: row.source_type,
      sourceId: row.source_id,
      chunkIndex: row.chunk_index,
      snippet: toSnippet(row.content),
      content: row.content,
      similarity: Number(row.similarity.toFixed(4)),
    }));
}
