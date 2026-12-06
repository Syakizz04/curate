import { createFilteringEngine } from "@curate/core";
import type { ContentItem, FilterAction, FilterRule, InterestProfile } from "@curate/domain";
import { HybridFilteringEngine } from "../classifiers/index.js";
import type { ContentClassifier } from "../interfaces/index.js";

export interface EvaluationSample {
  item: ContentItem;
  expectedAction: FilterAction;
  category: string;
  notes?: string;
}

export interface EvaluationDataset {
  version: number;
  description: string;
  rules: FilterRule[];
  profile: InterestProfile;
  unwantedPrototypes: string[];
  samples: EvaluationSample[];
}

export interface EvaluationMetrics {
  strategy: "rule-based" | "local-ai" | "hybrid";
  total: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  falsePositiveRate: number;
  falseNegativeRate: number;
  initTimeMs: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
}

function round(value: number): number {
  return Number(value.toFixed(4));
}

function computePercentile(sorted: readonly number[], percentile: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * percentile));
  return sorted[idx] ?? 0;
}

function summarize(
  strategy: EvaluationMetrics["strategy"],
  outcomes: ReadonlyArray<{ expected: FilterAction; actual: FilterAction; latencyMs: number }>,
  initTimeMs: number,
): EvaluationMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const outcome of outcomes) {
    if (outcome.expected === "hide" && outcome.actual === "hide") tp++;
    else if (outcome.expected === "show" && outcome.actual === "hide") fp++;
    else if (outcome.expected === "show" && outcome.actual === "show") tn++;
    else fn++;
  }

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const falsePositiveRate = fp + tn === 0 ? 0 : fp / (fp + tn);
  const falseNegativeRate = fn + tp === 0 ? 0 : fn / (fn + tp);

  const latencies = outcomes.map((o) => o.latencyMs).sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length === 0 ? 0 : latencies.reduce((acc, v) => acc + v, 0) / latencies.length;

  return {
    strategy,
    total: outcomes.length,
    tp,
    fp,
    tn,
    fn,
    precision: round(precision),
    recall: round(recall),
    f1: round(f1),
    falsePositiveRate: round(falsePositiveRate),
    falseNegativeRate: round(falseNegativeRate),
    initTimeMs: round(initTimeMs),
    avgLatencyMs: round(avgLatencyMs),
    p95LatencyMs: round(computePercentile(latencies, 0.95)),
  };
}

export async function compareFilteringStrategies(
  dataset: EvaluationDataset,
  classifier: ContentClassifier,
  options: { hideThreshold?: number } = {},
): Promise<{
  ruleBased: EvaluationMetrics;
  localAi: EvaluationMetrics;
  hybrid: EvaluationMetrics;
}> {
  const ruleEngine = createFilteringEngine();
  const hideThreshold = options.hideThreshold ?? 0.35;

  // 1. Rule-based baseline
  const ruleOutcomes: Array<{ expected: FilterAction; actual: FilterAction; latencyMs: number }> =
    [];
  for (const sample of dataset.samples) {
    const start = Date.now();
    const decision = ruleEngine.evaluate(sample.item, dataset.rules);
    ruleOutcomes.push({
      expected: sample.expectedAction,
      actual: decision.action,
      latencyMs: Date.now() - start,
    });
  }
  const ruleBased = summarize("rule-based", ruleOutcomes, 0);

  // 2. Local AI standalone
  const initStart = Date.now();
  await classifier.initialize();
  const initTimeMs = Date.now() - initStart;

  const aiOutcomes: Array<{ expected: FilterAction; actual: FilterAction; latencyMs: number }> = [];
  for (const sample of dataset.samples) {
    const start = Date.now();
    const res = await classifier.classify(sample.item, dataset.profile);
    const actual: FilterAction =
      res.label === "unwanted" && res.unwantedScore >= hideThreshold ? "hide" : "show";
    aiOutcomes.push({
      expected: sample.expectedAction,
      actual,
      latencyMs: Date.now() - start,
    });
  }
  const localAi = summarize("local-ai", aiOutcomes, initTimeMs);

  // 3. Hybrid (deterministic rules first, AI secondary)
  const hybridEngine = new HybridFilteringEngine({
    ruleEngine,
    classifier,
    hideConfidenceThreshold: hideThreshold,
  });
  const hybridOutcomes: Array<{ expected: FilterAction; actual: FilterAction; latencyMs: number }> =
    [];
  for (const sample of dataset.samples) {
    const start = Date.now();
    const decision = await hybridEngine.evaluate(sample.item, dataset.rules, dataset.profile, true);
    hybridOutcomes.push({
      expected: sample.expectedAction,
      actual: decision.action,
      latencyMs: Date.now() - start,
    });
  }
  const hybrid = summarize("hybrid", hybridOutcomes, initTimeMs);

  await classifier.dispose();

  return { ruleBased, localAi, hybrid };
}
