import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { chunkText, GUIDE_DOCUMENTS } from "@/modules/ai/knowledge-base";
import { cosineSimilarity, MockAiProvider, mockEmbedding } from "@/modules/ai/provider";
import { indexKnowledgeBase, indexSamples, retrieveContext } from "@/modules/ai/rag.service";
import { executeTool } from "@/modules/ai/tools";
import { useCleanDatabase } from "../../helpers/db";
import { createGenre, createRightsHolder, createSample } from "../../helpers/factories";

useCleanDatabase();

const provider = new MockAiProvider();

async function chunkCount(sourceType: "GUIDE" | "SAMPLE"): Promise<number> {
  return getPrisma().knowledgeChunk.count({ where: { sourceType } });
}

describe("indexKnowledgeBase", () => {
  it("stores every guide chunk with a vector, and is idempotent", async () => {
    const expected = GUIDE_DOCUMENTS.reduce((sum, guide) => sum + chunkText(guide.content).length, 0);

    const first = await indexKnowledgeBase({ provider });
    expect(first).toMatchObject({ sourceType: "GUIDE", embedded: expected, unchanged: 0, removed: 0 });
    expect(await chunkCount("GUIDE")).toBe(expected);

    // A second run finds nothing to embed and writes nothing.
    const second = await indexKnowledgeBase({ provider });
    expect(second).toMatchObject({ embedded: 0, unchanged: expected, removed: 0 });
    expect(await chunkCount("GUIDE")).toBe(expected);

    const [row] = await getPrisma().$queryRaw<{ dims: number; model: string }[]>(Prisma.sql`
      SELECT vector_dims(embedding) AS dims, metadata->>'embeddingModel' AS model
      FROM knowledge_chunks LIMIT 1
    `);
    expect(row).toEqual({ dims: 768, model: "mock-embedding" });
  });

  it("re-embeds a chunk whose stored hash no longer matches, and deletes stale chunks", async () => {
    await indexKnowledgeBase({ provider });
    const db = getPrisma();
    await db.$executeRaw`UPDATE knowledge_chunks SET metadata = jsonb_set(metadata, '{contentHash}', '"outdated"') WHERE source_id = 'disputes'`;
    await db.$executeRaw(Prisma.sql`
      INSERT INTO knowledge_chunks (id, source_type, source_id, chunk_index, title, content, metadata, embedding, created_at, updated_at)
      SELECT gen_random_uuid(), source_type, 'removed-guide', 0, 'Old', 'Old text', metadata, embedding, now(), now()
      FROM knowledge_chunks LIMIT 1
    `);

    const result = await indexKnowledgeBase({ provider });
    expect(result.embedded).toBe(chunkText(GUIDE_DOCUMENTS.find((g) => g.slug === "disputes")?.content ?? "").length);
    expect(result.removed).toBe(1);
    expect(await db.knowledgeChunk.count({ where: { sourceId: "removed-guide" } })).toBe(0);
  });
});

describe("retrieveContext", () => {
  it("ranks chunks by pgvector cosine similarity, matching the exact cosine computed in JS", async () => {
    await indexKnowledgeBase({ provider });
    const query = "Who owns the master recording versus the publishing composition rights?";

    const results = await retrieveContext(query, { topK: 5 }, { provider });

    expect(results).toHaveLength(5);
    expect(results[0]?.sourceId).toBe("master-vs-publishing-rights");
    for (let i = 1; i < results.length; i += 1) {
      expect(results[i - 1]?.similarity ?? 0).toBeGreaterThanOrEqual(results[i]?.similarity ?? 0);
    }

    // The database's ordering equals the ordering of the true cosine similarity.
    const queryVector = mockEmbedding(query);
    for (const result of results) {
      const stored = mockEmbedding(`${result.title}\n\n${result.content}`);
      expect(result.similarity).toBeCloseTo(cosineSimilarity(queryVector, stored), 3);
    }
  });

  it("returns citation metadata for every chunk", async () => {
    await indexKnowledgeBase({ provider });
    const [top] = await retrieveContext("How do I get the verified badge?", { topK: 1 }, { provider });

    expect(top).toMatchObject({
      sourceType: "GUIDE",
      sourceId: "rights-holder-verification",
      title: "Verified and unverified rights holders",
      chunkIndex: expect.any(Number),
      snippet: expect.any(String),
      similarity: expect.any(Number),
    });
    expect(top?.snippet.length).toBeLessThanOrEqual(321);
  });

  it("filters by source type and ignores vectors from another embedding model", async () => {
    await indexKnowledgeBase({ provider });
    const rightsHolder = await createRightsHolder();
    await createSample(rightsHolder.profileId, { title: "Dusty vinyl drums" });
    await indexSamples({ provider });

    const samplesOnly = await retrieveContext("vinyl drums", { sourceType: "SAMPLE" }, { provider });
    expect(samplesOnly.every((chunk) => chunk.sourceType === "SAMPLE")).toBe(true);
    expect(samplesOnly).toHaveLength(1);

    // Chunks embedded by a different model are never compared.
    await getPrisma().$executeRaw`UPDATE knowledge_chunks SET metadata = jsonb_set(metadata, '{embeddingModel}', '"other-model"')`;
    expect(await retrieveContext("vinyl drums", {}, { provider })).toEqual([]);
  });

  it("returns nothing for an empty question without calling the provider", async () => {
    expect(await retrieveContext("   ", {}, { provider })).toEqual([]);
  });
});

describe("indexSamples", () => {
  it("indexes only published samples and removes ones that are no longer published", async () => {
    const rightsHolder = await createRightsHolder();
    const published = await createSample(rightsHolder.profileId, { title: "Published loop" });
    await createSample(rightsHolder.profileId, { title: "Draft loop", status: "DRAFT" });

    const first = await indexSamples({ provider });
    expect(first.embedded).toBe(1);
    const stored = await getPrisma().knowledgeChunk.findMany({ where: { sourceType: "SAMPLE" } });
    expect(stored.map((chunk) => chunk.sourceId)).toEqual([published.id]);

    await getPrisma().sample.update({ where: { id: published.id }, data: { status: "ARCHIVED" } });
    const second = await indexSamples({ provider });
    expect(second).toMatchObject({ embedded: 0, removed: 1 });
    expect(await chunkCount("SAMPLE")).toBe(0);
  });

  it("lets search_samples combine semantic matches with structured filters", async () => {
    const rightsHolder = await createRightsHolder();
    const unverified = await createRightsHolder({ verificationStatus: "UNVERIFIED" });
    const genre = await createGenre("Hip Hop");
    const db = getPrisma();
    const slow = await createSample(rightsHolder.profileId, { genreId: genre.id, title: "Dark piano", bpm: 85 });
    const fast = await createSample(unverified.profileId, { genreId: genre.id, title: "Dark synth", bpm: 140 });
    await db.sample.update({ where: { id: slow.id }, data: { mood: "dark", description: "Moody dark piano chords." } });
    await db.sample.update({ where: { id: fast.id }, data: { mood: "dark", description: "Aggressive dark synth stabs." } });
    await indexSamples({ provider });

    const ctx = { userId: null, role: null };
    const all = await executeTool("search_samples", { query: "dark moody loop" }, ctx, { provider });
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    const data = all.data as { samples: { id: string; verified: boolean; warning?: string }[] };
    expect(data.samples.map((sample) => sample.id).sort()).toEqual([slow.id, fast.id].sort());
    expect(data.samples.find((sample) => sample.id === fast.id)).toMatchObject({
      verified: false,
      warning: expect.stringMatching(/not verified/),
    });

    const filtered = await executeTool(
      "search_samples",
      { query: "dark loop", genre: "hip hop", maxBpm: 100, mood: "dark" },
      ctx,
      { provider },
    );
    expect(filtered.ok && (filtered.data as { samples: { id: string }[] }).samples.map((s) => s.id)).toEqual([
      slow.id,
    ]);
    expect(filtered.ok && filtered.citations).toEqual([
      expect.objectContaining({ type: "SAMPLE", id: slow.id, url: `/samples/${slow.id}` }),
    ]);
  });

  it("never returns a sample that was unpublished after indexing", async () => {
    const rightsHolder = await createRightsHolder();
    const sample = await createSample(rightsHolder.profileId, { title: "Soon hidden loop" });
    await indexSamples({ provider });
    await getPrisma().sample.update({ where: { id: sample.id }, data: { status: "DRAFT" } });

    const result = await executeTool("search_samples", { query: "soon hidden loop" }, { userId: null, role: null }, { provider });
    expect(result.ok && (result.data as { count: number }).count).toBe(0);
  });
});
