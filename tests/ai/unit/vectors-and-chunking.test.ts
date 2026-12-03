import { describe, expect, it } from "vitest";
import { chunkText, GUIDE_DOCUMENTS, searchGuidesByKeyword } from "@/modules/ai/knowledge-base";
import {
  cosineSimilarity,
  EMBEDDING_DIMENSIONS,
  l2Normalize,
  MockAiProvider,
  mockEmbedding,
} from "@/modules/ai/provider";
import { toSnippet, toVectorLiteral } from "@/modules/ai/rag.service";

const length = (vector: number[]) => Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));

describe("l2Normalize", () => {
  it("scales a vector to unit length and keeps its direction", () => {
    const normalized = l2Normalize([3, 4]);
    expect(normalized).toEqual([0.6, 0.8]);
    expect(length(normalized)).toBeCloseTo(1, 12);
    expect(cosineSimilarity(normalized, [3, 4])).toBeCloseTo(1, 12);
  });

  it("normalises a truncated 768-dimension embedding", () => {
    const raw = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, index) => Math.sin(index) * 3);
    expect(length(l2Normalize(raw))).toBeCloseTo(1, 10);
  });

  it("leaves a zero vector unchanged instead of dividing by zero", () => {
    expect(l2Normalize([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it("does not modify its input", () => {
    const input = [1, 1];
    l2Normalize(input);
    expect(input).toEqual([1, 1]);
  });
});

describe("cosineSimilarity", () => {
  it("is 1 for the same direction, 0 for orthogonal, -1 for opposite", () => {
    expect(cosineSimilarity([1, 0], [5, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 2])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
  });

  it("rejects vectors of different lengths", () => {
    expect(() => cosineSimilarity([1], [1, 2])).toThrow();
  });
});

describe("mock embeddings", () => {
  it("are deterministic, 768-dimensional and unit length", async () => {
    const provider = new MockAiProvider();
    const [first, second] = await provider.embedText(["dark trap loop", "dark trap loop"]);
    expect(first).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(first).toEqual(second);
    expect(length(first ?? [])).toBeCloseTo(1, 10);
  });

  it("place texts that share words closer together", () => {
    const query = mockEmbedding("master recording rights");
    const related = mockEmbedding("who owns the master recording rights of a sample");
    const unrelated = mockEmbedding("an admin reviews verification evidence");
    expect(cosineSimilarity(query, related)).toBeGreaterThan(cosineSimilarity(query, unrelated));
  });

  it("still return a unit vector for empty text", () => {
    expect(length(mockEmbedding(""))).toBeCloseTo(1, 10);
  });
});

describe("toVectorLiteral", () => {
  it("formats 768 numbers in pgvector's text format", () => {
    const literal = toVectorLiteral(new Array(EMBEDDING_DIMENSIONS).fill(0.5));
    expect(literal.startsWith("[0.5,0.5")).toBe(true);
    expect(literal.endsWith("]")).toBe(true);
  });

  it("rejects the wrong size and non-finite values, so nothing odd reaches SQL", () => {
    expect(() => toVectorLiteral([1, 2, 3])).toThrow();
    const withNaN = new Array(EMBEDDING_DIMENSIONS).fill(0);
    withNaN[10] = Number.NaN;
    expect(() => toVectorLiteral(withNaN)).toThrow();
  });
});

describe("chunkText", () => {
  it("returns nothing for empty text and one chunk for short text", () => {
    expect(chunkText("   ")).toEqual([]);
    expect(chunkText("A short paragraph.")).toEqual([{ index: 0, content: "A short paragraph." }]);
  });

  it("never exceeds maxChars and numbers chunks in order", () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} has a few words in it.`).join("\n\n");
    const chunks = chunkText(text, { maxChars: 200, overlap: 40 });
    expect(chunks.length).toBeGreaterThan(3);
    chunks.forEach((chunk, index) => {
      expect(chunk.index).toBe(index);
      expect(chunk.content.length).toBeLessThanOrEqual(200);
    });
  });

  it("keeps every paragraph's text", () => {
    const paragraphs = Array.from({ length: 12 }, (_, i) => `Fact number ${i} is here.`);
    const joined = chunkText(paragraphs.join("\n\n"), { maxChars: 120, overlap: 30 })
      .map((chunk) => chunk.content)
      .join(" ");
    for (const paragraph of paragraphs) expect(joined).toContain(paragraph);
  });

  it("carries an overlap from the previous chunk", () => {
    const text = ["alpha bravo charlie delta echo foxtrot", "golf hotel india juliet kilo lima"].join("\n\n");
    const [first, second] = chunkText(text, { maxChars: 60, overlap: 20 });
    expect(first?.content).toBe("alpha bravo charlie delta echo foxtrot");
    // The last 20 characters of the first chunk, cut at a word boundary.
    expect(second?.content).toBe("delta echo foxtrot\n\ngolf hotel india juliet kilo lima");
  });

  it("splits an over-long sentence on word boundaries", () => {
    const sentence = Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkText(sentence, { maxChars: 100, overlap: 0 });
    expect(chunks.every((chunk) => chunk.content.length <= 100)).toBe(true);
    expect(chunks.map((chunk) => chunk.content).join(" ")).toBe(sentence);
  });

  it("is deterministic", () => {
    const text = GUIDE_DOCUMENTS[0]?.content ?? "";
    expect(chunkText(text)).toEqual(chunkText(text));
  });

  it("chunks every guide within the default size", () => {
    for (const guide of GUIDE_DOCUMENTS) {
      const chunks = chunkText(guide.content);
      expect(chunks.length).toBeGreaterThan(0);
      expect(chunks.every((chunk) => chunk.content.length <= 1200)).toBe(true);
    }
  });
});

describe("the knowledge base", () => {
  it("has unique guide slugs", () => {
    const slugs = GUIDE_DOCUMENTS.map((guide) => guide.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("covers every licensing status and the legal boundaries", () => {
    const all = GUIDE_DOCUMENTS.map((guide) => guide.content).join("\n");
    for (const status of [
      "PENDING",
      "UNDER_REVIEW",
      "OFFER_SENT",
      "COUNTER_OFFERED",
      "APPROVED",
      "REJECTED",
      "CANCELLED",
      "EXPIRED",
      "VERIFIED",
      "UNVERIFIED",
    ]) {
      expect(all).toContain(status);
    }
    expect(all).toMatch(/does not provide legal advice/);
    expect(all).toMatch(/Silence is never consent/);
  });

  it("falls back to keyword search over the guides", () => {
    const [best] = searchGuidesByKeyword("publishing composition rights", 3);
    expect(best?.guide.slug).toBe("master-vs-publishing-rights");
  });
});

describe("toSnippet", () => {
  it("flattens whitespace and shortens long text at a word boundary", () => {
    expect(toSnippet("a\n\n b")).toBe("a b");
    const snippet = toSnippet("word ".repeat(200), 50);
    expect(snippet.length).toBeLessThanOrEqual(51);
    expect(snippet.endsWith("…")).toBe(true);
  });
});
