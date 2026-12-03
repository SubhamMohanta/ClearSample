/**
 * Builds or refreshes the AI assistant's vector index.
 *
 *   npm run ai:index
 *
 * Embeds the help guides (knowledge-base.ts) and every published sample into
 * knowledge_chunks. Safe to run any time: unchanged chunks are skipped (no
 * API call), changed ones are re-embedded, and chunks of removed guides or
 * unpublished samples are deleted. Uses AI_PROVIDER from .env: "gemini" calls
 * the Gemini embedding API with small, spaced-out batches; "mock" is offline.
 */
try {
  process.loadEnvFile();
} catch {
  // No .env file; the variables may already be set.
}

import { getPrisma } from "@/lib/prisma";
import { getAiProvider } from "@/modules/ai/provider";
import { indexKnowledgeBase, indexSamples } from "@/modules/ai/rag.service";

async function main() {
  const provider = getAiProvider();
  console.log(`Indexing with provider "${provider.name}" (embedding model: ${provider.embeddingModel})`);
  const onProgress = (message: string) => console.log(`  ${message}`);

  for (const result of [
    await indexKnowledgeBase({ onProgress }),
    await indexSamples({ onProgress }),
  ]) {
    console.log(
      `${result.sourceType}: ${result.embedded} embedded, ${result.unchanged} unchanged, ${result.removed} removed`,
    );
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => getPrisma().$disconnect());
