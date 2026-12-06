import type { ContentItem, InterestProfile } from "@curate/domain";

export type ClassificationLabel = "wanted" | "unwanted" | "neutral";

export interface ClassificationResult {
  contentId: string;
  label: ClassificationLabel;
  wantedScore: number;
  unwantedScore: number;
  confidence: number;
  reason: string;
  modelId: string;
  latencyMs: number;
}

export interface ContentClassifier {
  readonly modelId: string;

  initialize(): Promise<void>;

  classify(content: ContentItem, profile: InterestProfile): Promise<ClassificationResult>;

  dispose(): Promise<void>;
}

export interface TextEmbedder {
  readonly modelId: string;
  readonly dimensions: number;

  initialize(): Promise<void>;

  embed(text: string): Promise<Float32Array>;

  dispose(): Promise<void>;
}

export interface CandidateEmbeddingModel {
  id: string;
  dimensions: number;
  approxQuantizedSizeMb: number;
  multilingual: boolean;
  notes: string;
}

export const CANDIDATE_EMBEDDING_MODELS: readonly CandidateEmbeddingModel[] = [
  {
    id: "intfloat/multilingual-e5-small",
    dimensions: 384,
    approxQuantizedSizeMb: 118,
    multilingual: true,
    notes: "Strong multilingual retrieval performance; requires query/passage prefixing.",
  },
  {
    id: "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
    dimensions: 384,
    approxQuantizedSizeMb: 118,
    multilingual: true,
    notes: "Balanced paraphrase similarity across 50+ languages.",
  },
  {
    id: "curate/local-hash-ngram-v1",
    dimensions: 256,
    approxQuantizedSizeMb: 0,
    multilingual: true,
    notes: "Zero-weight deterministic lexical+character n-gram baseline for offline evaluation.",
  },
];
