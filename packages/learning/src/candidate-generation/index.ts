import { matchesSourceValue, matchesTextRule, normalizeSource, normalizeText } from "@curate/core";
import type {
  FeedbackEvent,
  FilterRule,
  Platform,
  RuleSuggestion,
  RuleType,
  SuggestionEvidence,
} from "@curate/domain";
import { analyzeFeedbackEvents } from "../feedback-analysis/index.js";
import { extractPatternsFromEvent } from "../pattern-extraction/index.js";

export interface BackgroundTermStats {
  totalDocuments: number;
  patternDocCounts: Record<string, number>;
}

export interface CandidatePatternAggregate {
  key: string;
  type: Extract<RuleType, "blocked_keyword" | "blocked_phrase" | "blocked_source">;
  value: string;
  platforms: Platform[];
  occurrenceCount: number;
  distinctContentCount: number;
  supportingFeedbackIds: string[];
  examples: SuggestionEvidence[];
  isHashtag: boolean;
  conflictsWithInterests: boolean;
  /** Contrastive enrichment ratio: P(term | dismissed) / P(term | seen feed). */
  contrastiveLift?: number;
}

export interface GenerateCandidatesOptions {
  feedback: readonly FeedbackEvent[];
  rules: readonly FilterRule[];
  existingSuggestions?: readonly RuleSuggestion[];
  interests?: readonly string[];
  backgroundStats?: BackgroundTermStats;
  minDistinctContent?: number;
  newEvidenceDeltaForRejected?: number;
}

function makeCandidateKey(type: RuleType, value: string): string {
  const normalized =
    type === "blocked_source" || type === "allowed_source"
      ? normalizeSource(value)
      : normalizeText(value);
  return `${type}::${normalized}`;
}

function isCoveredByActiveRules(
  type: RuleType,
  value: string,
  platforms: readonly Platform[],
  rules: readonly FilterRule[],
): boolean {
  return rules.some((rule) => {
    if (!rule.enabled) return false;
    const coversAllPlatforms = platforms.every((p) => rule.platforms.includes(p));
    if (!coversAllPlatforms) return false;

    if (type === "blocked_source" && rule.type === "blocked_source") {
      return matchesSourceValue(value, rule.value);
    }

    if (
      (type === "blocked_keyword" || type === "blocked_phrase") &&
      (rule.type === "blocked_keyword" || rule.type === "blocked_phrase")
    ) {
      return normalizeText(rule.value) === normalizeText(value);
    }

    return false;
  });
}

function conflictsWithDesirableContent(
  type: RuleType,
  value: string,
  rules: readonly FilterRule[],
  interests: readonly string[],
): boolean {
  // Check explicit allow rules
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.type === "allowed_source" && type === "blocked_source") {
      if (matchesSourceValue(value, rule.value)) return true;
    }
    if (
      rule.type === "allowed_keyword" &&
      (type === "blocked_keyword" || type === "blocked_phrase")
    ) {
      if (matchesTextRule(rule.value, value) || matchesTextRule(value, rule.value)) {
        return true;
      }
    }
  }

  // Check user interest profile labels
  for (const interest of interests) {
    if (matchesTextRule(interest, value) || matchesTextRule(value, interest)) {
      return true;
    }
  }

  return false;
}

export function generateCandidateAggregates(
  options: GenerateCandidatesOptions,
): CandidatePatternAggregate[] {
  const minDistinctContent = options.minDistinctContent ?? 2;
  const newEvidenceDelta = options.newEvidenceDeltaForRejected ?? 2;
  const interests = options.interests ?? [];
  const existingSuggestions = options.existingSuggestions ?? [];

  const { negativeEvents } = analyzeFeedbackEvents(options.feedback);
  if (negativeEvents.length === 0) {
    return [];
  }

  const existingByKey = new Map<string, RuleSuggestion>();
  for (const suggestion of existingSuggestions) {
    existingByKey.set(makeCandidateKey(suggestion.type, suggestion.value), suggestion);
  }

  const buckets = new Map<
    string,
    {
      type: Extract<RuleType, "blocked_keyword" | "blocked_phrase" | "blocked_source">;
      value: string;
      platforms: Set<Platform>;
      contentIds: Set<string>;
      feedbackIds: Set<string>;
      examples: SuggestionEvidence[];
      isHashtag: boolean;
    }
  >();

  for (const event of negativeEvents) {
    const patterns = extractPatternsFromEvent(event);
    for (const pattern of patterns) {
      const key = makeCandidateKey(pattern.type, pattern.value);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          type: pattern.type,
          value: pattern.value,
          platforms: new Set(),
          contentIds: new Set(),
          feedbackIds: new Set(),
          examples: [],
          isHashtag: Boolean(pattern.isHashtag),
        };
        buckets.set(key, bucket);
      }

      bucket.platforms.add(event.platform);
      bucket.feedbackIds.add(event.id);
      if (pattern.isHashtag) {
        bucket.isHashtag = true;
      }

      if (!bucket.contentIds.has(event.contentId)) {
        bucket.contentIds.add(event.contentId);
        if (bucket.examples.length < 5) {
          bucket.examples.push({
            feedbackId: event.id,
            contentId: event.contentId,
            platform: event.platform,
            ...(event.title ? { title: event.title } : {}),
            ...(event.source ? { source: event.source } : {}),
            createdAt: event.createdAt,
          });
        }
      }
    }
  }

  const distinctNegativePosts = new Set(negativeEvents.map((e) => e.contentId)).size;
  const bg = options.backgroundStats;
  const hasUsableBackground = bg !== undefined && bg.totalDocuments >= 10;

  const candidates: CandidatePatternAggregate[] = [];

  for (const [key, bucket] of buckets.entries()) {
    const distinctContentCount = bucket.contentIds.size;
    if (distinctContentCount < minDistinctContent) {
      continue;
    }

    const platforms = Array.from(bucket.platforms).sort();

    // Never suggest rules that already exist in active rules
    if (isCoveredByActiveRules(bucket.type, bucket.value, platforms, options.rules)) {
      continue;
    }

    // Do not regenerate rejected suggestions without sufficient new evidence
    const existing = existingByKey.get(key);
    if (existing?.status === "approved") {
      continue;
    }
    if (existing?.status === "rejected") {
      const previousCount = existing.rejectedAtFeedbackCount ?? existing.distinctContentCount;
      if (distinctContentCount < previousCount + newEvidenceDelta) {
        continue;
      }
    }

    const conflictsWithInterests = conflictsWithDesirableContent(
      bucket.type,
      bucket.value,
      options.rules,
      interests,
    );
    if (conflictsWithInterests) {
      continue;
    }

    // Contrastive lift filter (language-agnostic): suppress ubiquitous feed words/phrases
    // that appear across normal posts at nearly the same rate as in dismissed posts.
    let contrastiveLift: number | undefined;
    if (hasUsableBackground && bucket.type !== "blocked_source") {
      const bgCount = bg.patternDocCounts[key] ?? 0;
      const bgRate = bgCount / bg.totalDocuments;
      const smoothedBgRate = (bgCount + 1) / (bg.totalDocuments + 2);
      const dismissedRate = distinctContentCount / Math.max(1, distinctNegativePosts);
      contrastiveLift = Number((dismissedRate / smoothedBgRate).toFixed(2));

      if (bgRate >= 0.25 && contrastiveLift < 1.8) {
        continue;
      }
    }

    candidates.push({
      key,
      type: bucket.type,
      value: bucket.value,
      platforms,
      occurrenceCount: bucket.feedbackIds.size,
      distinctContentCount,
      supportingFeedbackIds: Array.from(bucket.feedbackIds).sort(),
      examples: bucket.examples,
      isHashtag: bucket.isHashtag,
      conflictsWithInterests,
      ...(contrastiveLift !== undefined ? { contrastiveLift } : {}),
    });
  }

  return candidates;
}
