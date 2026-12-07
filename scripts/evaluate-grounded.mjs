import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EmbeddingSimilarityClassifier,
  HybridFilteringEngine,
  LocalHashNgramEmbedder,
  compareFilteringStrategies,
} from "../packages/ai/dist/index.js";
import { createFilteringEngine } from "../packages/core/dist/index.js";
import {
  extractBackgroundPatternKeys,
  generateRankedSuggestions,
} from "../packages/learning/dist/index.js";

const datasetPath = resolve(process.cwd(), "tests/fixtures/grounded-evaluation-dataset.json");
const dataset = JSON.parse(readFileSync(datasetPath, "utf8"));

// Note: keep only valid RuleTypes (check schema integrity!)
const engine = createFilteringEngine();
const embedder = new LocalHashNgramEmbedder(256);
const classifier = new EmbeddingSimilarityClassifier({
  embedder,
  unwantedPrototypes: dataset.unwantedPrototypes,
  unwantedThreshold: 0.34,
  wantedMargin: 0.08,
});

const report = await compareFilteringStrategies(dataset, classifier, {
  hideThreshold: 0.34,
});

console.log(
  "=== Grounded Real-World Evaluation (42 items: 14 Reddit, 14 YouTube, 14 Threads) ===\n",
);
console.table([report.ruleBased, report.localAi, report.hybrid]);

// Inspect exact per-item misclassifications for rule-based and hybrid
console.log("\n--- Rule-Based Misclassifications ---");
for (const sample of dataset.samples) {
  const decision = engine.evaluate(sample.item, dataset.rules);
  if (decision.action !== sample.expectedAction) {
    console.log(
      `[${sample.item.id}] (${sample.item.platform}) expected=${sample.expectedAction} actual=${decision.action} | "${sample.item.title}" | reason=${decision.reason}`,
    );
  }
}

const hybridEmbedder = new LocalHashNgramEmbedder(256);
const hybridClassifier = new EmbeddingSimilarityClassifier({
  embedder: hybridEmbedder,
  unwantedPrototypes: dataset.unwantedPrototypes,
  unwantedThreshold: 0.34,
  wantedMargin: 0.08,
});
await hybridClassifier.initialize();
const hybridEngine = new HybridFilteringEngine({
  ruleEngine: engine,
  classifier: hybridClassifier,
  hideConfidenceThreshold: 0.34,
});

console.log("\n--- Hybrid Misclassifications ---");
for (const sample of dataset.samples) {
  const decision = await hybridEngine.evaluate(sample.item, dataset.rules, dataset.profile, true);
  if (decision.action !== sample.expectedAction) {
    console.log(
      `[${sample.item.id}] (${sample.item.platform}) expected=${sample.expectedAction} actual=${decision.action} | "${sample.item.title}" | reason=${decision.reason}`,
    );
  }
}
await hybridClassifier.dispose();

// Diagnostic 2: Stress-test @curate/learning on dismissed items from the grounded set
const bgCounts = {};
for (const sample of dataset.samples) {
  for (const key of extractBackgroundPatternKeys(sample.item)) {
    bgCounts[key] = (bgCounts[key] ?? 0) + 1;
  }
}

const dismissedFeedback = dataset.samples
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
  rules: [], // Dismiss-first user with zero upfront rules!
  interests: dataset.profile.interests.map((i) => i.label),
  backgroundStats: {
    totalDocuments: dataset.samples.length,
    patternDocCounts: bgCounts,
  },
});

console.log("\n--- Dismiss-First Learning Suggestions (Zero Upfront Rules) ---");
console.table(
  suggestions.map((s) => ({
    type: s.type,
    value: s.value,
    platforms: s.platforms.join(","),
    posts: s.distinctContentCount,
    confidence: s.confidence,
  })),
);
