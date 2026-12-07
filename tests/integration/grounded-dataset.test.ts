import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EmbeddingSimilarityClassifier,
  LocalHashNgramEmbedder,
  compareFilteringStrategies,
  type EvaluationDataset,
} from "@curate/ai";
import { createFilteringEngine } from "@curate/core";
import type { FeedbackEvent } from "@curate/domain";
import { extractBackgroundPatternKeys, generateRankedSuggestions } from "@curate/learning";
import { describe, expect, it } from "vitest";

function loadGroundedDataset(): EvaluationDataset {
  const path = resolve(process.cwd(), "tests/fixtures/grounded-evaluation-dataset.json");
  return JSON.parse(readFileSync(path, "utf8")) as EvaluationDataset;
}

describe("Grounded real-world test set (Reddit, YouTube, Threads)", () => {
  it("preserves 0% false positives across 42 grounded posts and verifies critical edge cases", async () => {
    const dataset = loadGroundedDataset();
    expect(dataset.samples).toHaveLength(42);

    const engine = createFilteringEngine();

    // Critical edge cases on real titles:
    // 1. Substring safety: "crypto" must NOT hide "cryptography"
    const cryptographyPost = dataset.samples.find((s) => s.item.id === "rd-14")!;
    expect(engine.evaluate(cryptographyPost.item, dataset.rules).action).toBe("show");

    // 2. Allowed source (Coffeezilla) overrides blocked_keyword ("gambling")
    const coffeezillaVideo = dataset.samples.find((s) => s.item.id === "yt-11")!;
    expect(engine.evaluate(coffeezillaVideo.item, dataset.rules).action).toBe("show");

    // 3. C++ / C# rules must NOT match "C in 100 Seconds"
    const cVideo = dataset.samples.find((s) => s.item.id === "yt-1")!;
    expect(
      engine.evaluate(cVideo.item, [
        {
          id: "r-cpp",
          type: "blocked_keyword",
          value: "C++",
          platforms: ["youtube"],
          enabled: true,
          origin: "manual",
          createdAt: "2026-12-07T00:00:00.000Z",
          updatedAt: "2026-12-07T00:00:00.000Z",
        },
      ]).action,
    ).toBe("show");

    // 4. Unicode diacritics: "Erdős-Rényi" matches "erdos renyi"
    const erdosVideo = dataset.samples.find((s) => s.item.id === "yt-7")!;
    expect(
      engine.evaluate(erdosVideo.item, [
        {
          id: "r-erdos",
          type: "blocked_phrase",
          value: "erdos renyi",
          platforms: ["youtube"],
          enabled: true,
          origin: "manual",
          createdAt: "2026-12-07T00:00:00.000Z",
          updatedAt: "2026-12-07T00:00:00.000Z",
        },
      ]).action,
    ).toBe("hide");

    // 5. Full benchmark comparison
    const embedder = new LocalHashNgramEmbedder(256);
    const classifier = new EmbeddingSimilarityClassifier({
      embedder,
      unwantedPrototypes: dataset.unwantedPrototypes,
      unwantedThreshold: 0.34,
      wantedMargin: 0.08,
    });

    const report = await compareFilteringStrategies(dataset, classifier, { hideThreshold: 0.34 });
    expect(report.ruleBased.falsePositiveRate).toBe(0);
    expect(report.hybrid.falsePositiveRate).toBe(0);
    expect(report.hybrid.recall).toBeGreaterThan(report.ruleBased.recall);
  });

  it("produces clean, deduplicated dismiss-first suggestions without glue words or redundant sub-phrases", () => {
    const dataset = loadGroundedDataset();
    const bgCounts: Record<string, number> = {};
    for (const sample of dataset.samples) {
      for (const key of extractBackgroundPatternKeys(sample.item)) {
        bgCounts[key] = (bgCounts[key] ?? 0) + 1;
      }
    }

    const dismissedFeedback: FeedbackEvent[] = dataset.samples
      .filter((s) => s.expectedAction === "hide")
      .map((s, idx) => ({
        id: `fb-${idx}`,
        contentId: s.item.id,
        platform: s.item.platform,
        action: "dismiss",
        title: s.item.title,
        ...(s.item.source ? { source: s.item.source } : {}),
        createdAt: "2026-12-07T00:00:00.000Z",
      }));

    const suggestions = generateRankedSuggestions({
      feedback: dismissedFeedback,
      rules: [],
      interests: dataset.profile.interests.map((i) => i.label),
      backgroundStats: {
        totalDocuments: dataset.samples.length,
        patternDocCounts: bgCounts,
      },
    });

    const values = suggestions.map((s) => s.value);

    // High-signal sources and topics ARE suggested
    expect(values).toContain("r/popculturechat");
    expect(values).toContain("mrbeast");
    expect(values).toContain("forex");
    expect(values).toContain("pop culture tweets");

    // Redundant sub-phrases with identical supporting posts are deduplicated
    expect(values).not.toContain("culture tweets");
    expect(values).not.toContain("pop culture");

    // Generic headline glue words & Malay stopwords are excluded
    expect(values).not.toContain("top");
    expect(values).not.toContain("past");
    expect(values).not.toContain("join");
    expect(values).not.toContain("tak");
    expect(values).not.toContain("nak");
  });
});
