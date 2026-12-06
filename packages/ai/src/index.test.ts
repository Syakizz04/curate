import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ContentItem, FilterRule, InterestProfile } from "@curate/domain";
import { describe, expect, it } from "vitest";
import {
  EmbeddingSimilarityClassifier,
  HybridFilteringEngine,
  LocalHashNgramEmbedder,
  LocalOnnxEmbedder,
  compareFilteringStrategies,
  type ContentClassifier,
  type EvaluationDataset,
} from "./index.js";

const NOW = "2026-01-01T00:00:00.000Z";

function loadDataset(): EvaluationDataset {
  const path = resolve(process.cwd(), "tests/fixtures/evaluation-dataset.json");
  return JSON.parse(readFileSync(path, "utf8")) as EvaluationDataset;
}

describe("@curate/ai classifier and evaluation harness", () => {
  it("falls back cleanly to deterministic rule-based filtering when AI model fails", async () => {
    const brokenClassifier: ContentClassifier = {
      modelId: "broken-local-model",
      initialize: async () => {
        throw new Error("ONNX weights missing");
      },
      classify: async () => {
        throw new Error("Inference crashed");
      },
      dispose: async () => {},
    };

    const hybrid = new HybridFilteringEngine({ classifier: brokenClassifier });
    const rules: FilterRule[] = [
      {
        id: "r1",
        type: "blocked_phrase",
        value: "celebrity gossip",
        platforms: ["reddit"],
        enabled: true,
        origin: "manual",
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    const profile: InterestProfile = { interests: [], updatedAt: NOW };

    const blockedItem: ContentItem = {
      id: "c1",
      platform: "reddit",
      title: "Celebrity gossip thread",
      url: "https://reddit.com/c1",
    };
    const safeItem: ContentItem = {
      id: "c2",
      platform: "reddit",
      title: "Systems engineering notes",
      url: "https://reddit.com/c2",
    };

    // Rule-matched item still hidden deterministically
    expect((await hybrid.evaluate(blockedItem, rules, profile, true)).action).toBe("hide");

    // Unmatched item falls back cleanly without throwing
    const fallbackDecision = await hybrid.evaluate(safeItem, rules, profile, true);
    expect(fallbackDecision.action).toBe("show");
    expect(fallbackDecision.reason).toContain("fallback");
  });

  it("reports clear error when LocalOnnxEmbedder is invoked without a local runtime", async () => {
    const onnx = new LocalOnnxEmbedder({
      modelId: "intfloat/multilingual-e5-small",
      localModelPath: "./models/e5-small",
    });
    await expect(onnx.initialize()).rejects.toThrow("Local ONNX runtime is not installed");
  });

  it("benchmarks rule-based vs local-ai vs hybrid strategies on the manually labelled dataset", async () => {
    const dataset = loadDataset();
    const embedder = new LocalHashNgramEmbedder(256);
    const classifier = new EmbeddingSimilarityClassifier({
      embedder,
      unwantedPrototypes: dataset.unwantedPrototypes,
      unwantedThreshold: 0.34,
      wantedMargin: 0.08,
    });

    const results = await compareFilteringStrategies(dataset, classifier, {
      hideThreshold: 0.34,
    });

    // Rule-based baseline should maintain 0% false positives on the curated dataset
    expect(results.ruleBased.falsePositiveRate).toBe(0);
    expect(results.ruleBased.total).toBe(dataset.samples.length);
    expect(results.hybrid.recall).toBeGreaterThanOrEqual(results.ruleBased.recall);
    expect(results.hybrid.falsePositiveRate).toBeLessThanOrEqual(0.1);
  });
});
