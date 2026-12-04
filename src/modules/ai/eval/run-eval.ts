/**
 * The AI assistant's evaluation suite.
 *
 *   npm run ai:eval                       offline, deterministic (MockAiProvider): free, CI-safe
 *   npm run ai:eval -- --live             real Gemini (GEMINI_API_KEY), 2.5 s between cases
 *
 * Options:
 *   --threshold=0.9    minimum pass rate; below it the process exits with code 1
 *                      (default 1.0 offline, 0.8 live)
 *   --delay-ms=2500    pause between live cases (free-tier requests per minute)
 *   --keep-db          keep the throwaway database for inspection
 *
 * Each run creates a fresh database next to the development one, applies the
 * migrations, seeds a small known world (fixtures.ts), indexes the guides and
 * samples, runs the 18 cases (cases.ts) through the real assistant pipeline,
 * then drops the database. The development data is never touched.
 *
 * Output: a scorecard on the terminal, the full report (timings, tokens,
 * answers) in .eval-report.json, and a stable summary in docs/ai-eval-report.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createThrowawayDatabase, resolveAdminUrl } from "./database";

type CliOptions = { live: boolean; threshold: number; delayMs: number; keepDb: boolean };

function parseArgs(argv: string[]): CliOptions {
  const value = (name: string) => argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
  const live = argv.includes("--live");
  const threshold = Number(value("threshold") ?? (live ? 0.8 : 1));
  const delayMs = Number(value("delay-ms") ?? (live ? 2500 : 0));
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error("--threshold must be a number between 0 and 1.");
  }
  if (!Number.isFinite(delayMs) || delayMs < 0) throw new Error("--delay-ms must be a positive number.");
  return { live, threshold, delayMs, keepDb: argv.includes("--keep-db") };
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  const root = process.cwd();

  if (options.live && !process.env.GEMINI_API_KEY) {
    throw new Error("--live needs GEMINI_API_KEY in .env.");
  }

  console.log("Creating a throwaway database and applying migrations...");
  const database = createThrowawayDatabase(resolveAdminUrl());
  // Point the app at the throwaway database before any module reads the environment.
  process.env.DATABASE_URL = database.url;
  process.env.AI_PROVIDER = options.live ? "gemini" : "mock";

  const { getPrisma } = await import("@/lib/prisma");
  try {
    const { getEnv } = await import("@/lib/env");
    const { GeminiProvider, MockAiProvider } = await import("../provider");
    const { indexKnowledgeBase, indexSamples } = await import("../rag.service");
    const { seedEvalWorld } = await import("./fixtures");
    const { formatScorecard, runEvaluation, toStableSummary } = await import("./harness");

    const env = getEnv();
    const provider =
      options.live && env.GEMINI_API_KEY
        ? new GeminiProvider({
            apiKey: env.GEMINI_API_KEY,
            chatModel: env.GEMINI_MODEL,
            embeddingModel: env.GEMINI_EMBEDDING_MODEL,
            fallbackModel: env.GEMINI_FALLBACK_MODEL,
            logUpstreamErrors: true,
          })
        : new MockAiProvider({ streamChunkDelayMs: 0 });

    const db = getPrisma();
    console.log("Seeding the eval world and indexing guides and samples...");
    const world = await seedEvalWorld(db);
    await indexKnowledgeBase({ provider, db });
    await indexSamples({ provider, db });

    console.log(`Running the cases (${options.live ? `live, ${options.delayMs} ms apart` : "offline mock"})...\n`);
    const report = await runEvaluation({
      provider,
      world,
      db,
      mode: options.live ? "live" : "mock",
      threshold: options.threshold,
      delayMs: options.delayMs,
      onCaseResult: (result, index, total) =>
        console.log(
          `  ${result.passed ? "PASS" : "FAIL"}  ${String(index + 1).padStart(2)}/${total}  ${result.id.padEnd(32)} ${String(result.latencyMs).padStart(6)} ms`,
        ),
    });

    console.log(`\n${formatScorecard(report)}\n`);

    writeFileSync(path.join(root, ".eval-report.json"), `${JSON.stringify(report, null, 2)}\n`);
    const summaryName = options.live ? "ai-eval-report.live.json" : "ai-eval-report.json";
    mkdirSync(path.join(root, "docs"), { recursive: true });
    writeFileSync(path.join(root, "docs", summaryName), `${JSON.stringify(toStableSummary(report), null, 2)}\n`);
    console.log(`Full report: .eval-report.json   Summary: docs/${summaryName}`);

    if (report.totals.passRate < options.threshold) {
      console.error(
        `Pass rate ${(report.totals.passRate * 100).toFixed(1)}% is below the threshold of ${(options.threshold * 100).toFixed(1)}%.`,
      );
      return 1;
    }
    return 0;
  } finally {
    await getPrisma().$disconnect();
    if (options.keepDb) console.log(`Kept the eval database: ${database.name}`);
    else database.drop();
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
