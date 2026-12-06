import { createFilteringEngine } from "@curate/core";
import type {
  ContentItem,
  FilterDecision,
  FilteringEngine,
  FilterRule,
  InterestProfile,
} from "@curate/domain";
import { noopLogger, type Logger } from "@curate/shared";
import { cosineSimilarity } from "../embeddings/index.js";
import type { ClassificationResult, ContentClassifier, TextEmbedder } from "../interfaces/index.js";

export interface EmbeddingClassifierOptions {
  embedder: TextEmbedder;
  unwantedPrototypes?: readonly string[];
  unwantedThreshold?: number;
  wantedMargin?: number;
}

function nowMs(): number {
  return Date.now();
}

export class EmbeddingSimilarityClassifier implements ContentClassifier {
  public readonly modelId: string;
  private readonly embedder: TextEmbedder;
  private readonly unwantedPrototypes: readonly string[];
  private readonly unwantedThreshold: number;
  private readonly wantedMargin: number;
  private unwantedVectors: Float32Array[] = [];
  private initialized = false;

  constructor(options: EmbeddingClassifierOptions) {
    this.embedder = options.embedder;
    this.modelId = options.embedder.modelId;
    this.unwantedPrototypes = options.unwantedPrototypes ?? [];
    this.unwantedThreshold = options.unwantedThreshold ?? 0.32;
    this.wantedMargin = options.wantedMargin ?? 0.08;
  }

  public async initialize(): Promise<void> {
    await this.embedder.initialize();
    this.unwantedVectors = [];
    for (const prototype of this.unwantedPrototypes) {
      this.unwantedVectors.push(await this.embedder.embed(prototype));
    }
    this.initialized = true;
  }

  public async classify(
    content: ContentItem,
    profile: InterestProfile,
  ): Promise<ClassificationResult> {
    const start = nowMs();
    if (!this.initialized) {
      await this.initialize();
    }

    const contentText = [content.title, content.description ?? "", content.source ?? ""]
      .filter(Boolean)
      .join(" ");
    const contentVec = await this.embedder.embed(contentText);

    let maxWanted = 0;
    for (const interest of profile.interests) {
      if (!interest.platforms.includes(content.platform)) {
        continue;
      }
      const interestVec = await this.embedder.embed(interest.label);
      const sim = cosineSimilarity(contentVec, interestVec);
      if (sim > maxWanted) {
        maxWanted = sim;
      }
    }

    let maxUnwanted = 0;
    for (const unwantedVec of this.unwantedVectors) {
      const sim = cosineSimilarity(contentVec, unwantedVec);
      if (sim > maxUnwanted) {
        maxUnwanted = sim;
      }
    }

    let label: ClassificationResult["label"] = "neutral";
    let reason = `Local AI neutral (unwanted=${maxUnwanted.toFixed(2)}, wanted=${maxWanted.toFixed(2)}).`;

    // Conservative decision boundary to minimize false positives on wanted content.
    if (maxWanted >= 0.25 && maxWanted + this.wantedMargin >= maxUnwanted) {
      label = "wanted";
      reason = `Local AI aligned with user interests (wanted=${maxWanted.toFixed(2)} vs unwanted=${maxUnwanted.toFixed(2)}).`;
    } else if (
      maxUnwanted >= this.unwantedThreshold &&
      maxUnwanted > maxWanted + this.wantedMargin
    ) {
      label = "unwanted";
      reason = `Local AI flagged unwanted similarity (unwanted=${maxUnwanted.toFixed(2)} > threshold ${this.unwantedThreshold.toFixed(2)}).`;
    }

    const confidence = Number(Math.max(maxWanted, maxUnwanted).toFixed(3));

    return {
      contentId: content.id,
      label,
      wantedScore: Number(maxWanted.toFixed(3)),
      unwantedScore: Number(maxUnwanted.toFixed(3)),
      confidence,
      reason,
      modelId: this.modelId,
      latencyMs: nowMs() - start,
    };
  }

  public async dispose(): Promise<void> {
    this.unwantedVectors = [];
    this.initialized = false;
    await this.embedder.dispose();
  }
}

export interface HybridEngineOptions {
  ruleEngine?: FilteringEngine;
  classifier?: ContentClassifier | null;
  hideConfidenceThreshold?: number;
  logger?: Logger;
}

/**
 * Evaluates deterministic rules first, then optionally consults a local classifier
 * when no rule explicitly hid or allowed the content.
 * Always falls back cleanly to the rule-based decision if AI is disabled or fails.
 */
export class HybridFilteringEngine {
  private readonly ruleEngine: FilteringEngine;
  private readonly classifier: ContentClassifier | null;
  private readonly hideConfidenceThreshold: number;
  private readonly logger: Logger;

  constructor(options: HybridEngineOptions = {}) {
    this.ruleEngine = options.ruleEngine ?? createFilteringEngine();
    this.classifier = options.classifier ?? null;
    this.hideConfidenceThreshold = options.hideConfidenceThreshold ?? 0.35;
    this.logger = options.logger ?? noopLogger;
  }

  public async evaluate(
    content: ContentItem,
    rules: readonly FilterRule[],
    profile: InterestProfile,
    aiEnabled: boolean,
  ): Promise<FilterDecision> {
    const ruleDecision = this.ruleEngine.evaluate(content, rules);

    // Deterministic rules (hard blocks, explicit allows, and standard blocks) always run first.
    if (
      ruleDecision.action === "hide" ||
      ruleDecision.matchedRules.length > 0 ||
      !aiEnabled ||
      !this.classifier
    ) {
      return ruleDecision;
    }

    try {
      const result = await this.classifier.classify(content, profile);
      if (result.label === "unwanted" && result.unwantedScore >= this.hideConfidenceThreshold) {
        return {
          contentId: content.id,
          action: "hide",
          matchedRules: [],
          reason: `Hidden by experimental local AI (${result.modelId}): ${result.reason}`,
        };
      }
      return {
        ...ruleDecision,
        reason: `${ruleDecision.reason} ${result.reason}`,
      };
    } catch (error) {
      this.logger.warn("Local AI classifier failed; falling back to rule-based decision", {
        contentId: content.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ...ruleDecision,
        reason: `${ruleDecision.reason} (Local AI unavailable; used deterministic rule-based fallback.)`,
      };
    }
  }
}
