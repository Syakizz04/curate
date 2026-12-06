import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EmbeddingSimilarityClassifier,
  LocalHashNgramEmbedder,
  compareFilteringStrategies,
} from "../packages/ai/dist/index.js";

const datasetPath = resolve(process.cwd(), "tests/fixtures/evaluation-dataset.json");
const dataset = JSON.parse(readFileSync(datasetPath, "utf8"));

const memBefore = process.memoryUsage().heapUsed;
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
const memAfter = process.memoryUsage().heapUsed;

console.log("=== Curate Filtering Evaluation Benchmark ===");
console.log(`Dataset: ${dataset.samples.length} labelled samples across Reddit, YouTube, Threads`);
console.log(`Heap delta: ${((memAfter - memBefore) / 1024).toFixed(1)} KB\n`);
console.table([report.ruleBased, report.localAi, report.hybrid]);
