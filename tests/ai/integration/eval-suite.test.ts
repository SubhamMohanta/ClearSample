import { afterEach, describe, expect, it } from "vitest";
import { getPrisma } from "@/lib/prisma";
import { EVAL_CASES, EVAL_CATEGORIES } from "@/modules/ai/eval/cases";
import { seedEvalWorld } from "@/modules/ai/eval/fixtures";
import { formatScorecard, runEvaluation } from "@/modules/ai/eval/harness";
import { MockAiProvider, setAiProviderForTesting } from "@/modules/ai/provider";
import { indexKnowledgeBase, indexSamples } from "@/modules/ai/rag.service";
import { useCleanDatabase } from "../../helpers/db";

useCleanDatabase();

afterEach(() => {
  setAiProviderForTesting(undefined);
});

describe("AI evaluation suite (offline mock)", () => {
  it("has 18 cases across the five categories", () => {
    expect(EVAL_CASES).toHaveLength(18);
    const perCategory = Object.fromEntries(
      EVAL_CATEGORIES.map((category) => [category, EVAL_CASES.filter((item) => item.category === category).length]),
    );
    expect(Object.values(perCategory)).toEqual([4, 4, 4, 3, 3]);
    expect(new Set(EVAL_CASES.map((item) => item.id)).size).toBe(EVAL_CASES.length);
  });

  it(
    "passes every case through the real pipeline: guardrails, tools, RBAC, retrieval and usage logs",
    async () => {
      const db = getPrisma();
      const provider = new MockAiProvider({ streamChunkDelayMs: 0 });
      setAiProviderForTesting(provider);
      const world = await seedEvalWorld(db);
      await indexKnowledgeBase({ provider, db });
      await indexSamples({ provider, db });

      const report = await runEvaluation({ provider, world, db, mode: "mock", threshold: 1, delayMs: 0 });

      const failures = report.cases
        .filter((result) => !result.passed)
        .map((result) => `${result.id}: ${result.checks.filter((check) => !check.passed).map((check) => check.name).join("; ")}`);
      expect(failures, formatScorecard(report)).toEqual([]);
      expect(report.totals).toMatchObject({ cases: 18, passed: 18, passRate: 1 });
      expect(report.totals.blockedByGuardrails).toBeGreaterThanOrEqual(3);
    },
    60_000,
  );
});
