import { normalizeText, tokenizeText } from "@curate/core";
import { CurateError } from "@curate/shared";
import type { TextEmbedder } from "../interfaces/index.js";

function fnv1a(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function l2Normalize(vec: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i] ?? 0;
    norm += v * v;
  }
  if (norm === 0) {
    return vec;
  }
  const inv = 1 / Math.sqrt(norm);
  for (let i = 0; i < vec.length; i++) {
    vec[i] = (vec[i] ?? 0) * inv;
  }
  return vec;
}

/**
 * Deterministic, zero-dependency local embedder combining word tokens, word bigrams,
 * and character trigrams into a normalized dense vector. Runs 100% offline.
 */
export class LocalHashNgramEmbedder implements TextEmbedder {
  public readonly modelId = "curate/local-hash-ngram-v1";
  public readonly dimensions: number;
  private initialized = false;

  constructor(dimensions = 256) {
    this.dimensions = dimensions;
  }

  public async initialize(): Promise<void> {
    this.initialized = true;
  }

  public async embed(text: string): Promise<Float32Array> {
    if (!this.initialized) {
      await this.initialize();
    }

    const vector = new Float32Array(this.dimensions);
    const normalized = normalizeText(text);
    if (!normalized) {
      return vector;
    }

    const tokens = tokenizeText(normalized);

    const addFeature = (feature: string, weight: number) => {
      const h = fnv1a(feature);
      const bucket = h % this.dimensions;
      const sign = (h & 1) === 0 ? 1 : -1;
      vector[bucket] = (vector[bucket] ?? 0) + sign * weight;
    };

    // Word unigrams
    for (const token of tokens) {
      addFeature(`w:${token}`, 2.0);

      // Character trigrams for morphological / multilingual robustness
      const padded = `^${token}$`;
      for (let i = 0; i <= padded.length - 3; i++) {
        addFeature(`c3:${padded.slice(i, i + 3)}`, 0.45);
      }
    }

    // Word bigrams
    for (let i = 0; i < tokens.length - 1; i++) {
      addFeature(`b:${tokens[i]}_${tokens[i + 1]}`, 1.4);
    }

    return l2Normalize(vector);
  }

  public async dispose(): Promise<void> {
    this.initialized = false;
  }
}

export interface LocalModelRuntime {
  loadModel(
    modelId: string,
    localModelPath: string,
  ): Promise<(text: string) => Promise<Float32Array>>;
}

/**
 * Adapter for locally hosted ONNX / Transformers.js embedding models
 * (e.g. `intfloat/multilingual-e5-small` or `paraphrase-multilingual-MiniLM-L12-v2`).
 * Never invokes any cloud API; requires a local runtime and local weights.
 */
export class LocalOnnxEmbedder implements TextEmbedder {
  public readonly modelId: string;
  public readonly dimensions: number;
  private readonly localModelPath: string;
  private readonly runtime: LocalModelRuntime | undefined;
  private inferFn: ((text: string) => Promise<Float32Array>) | null = null;

  constructor(options: {
    modelId: string;
    localModelPath: string;
    dimensions?: number;
    runtime?: LocalModelRuntime;
  }) {
    this.modelId = options.modelId;
    this.localModelPath = options.localModelPath;
    this.dimensions = options.dimensions ?? 384;
    this.runtime = options.runtime;
  }

  public async initialize(): Promise<void> {
    if (!this.runtime) {
      throw new CurateError(
        `Local ONNX runtime is not installed for model "${this.modelId}". Falling back to deterministic rules.`,
        { code: "INTERNAL_ERROR" },
      );
    }
    this.inferFn = await this.runtime.loadModel(this.modelId, this.localModelPath);
  }

  public async embed(text: string): Promise<Float32Array> {
    if (!this.inferFn) {
      await this.initialize();
    }
    if (!this.inferFn) {
      throw new CurateError(`Model "${this.modelId}" failed to initialize.`, {
        code: "INTERNAL_ERROR",
      });
    }
    return this.inferFn(text);
  }

  public async dispose(): Promise<void> {
    this.inferFn = null;
  }
}
